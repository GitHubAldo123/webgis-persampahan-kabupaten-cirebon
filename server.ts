import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  CIREBON_BOUNDARY_POLYGON,
  CIREBON_DISTRICTS,
  TPA_PROFILES,
  buildInitialFacilities,
} from './src/data/cirebonSeed.ts';
import { parseCoordinateString } from './src/lib/coordinateParser.ts';
import {
  annotateDuplicates,
  isPointInCirebonPolygon,
  runFullSpatialAnalysis,
} from './src/lib/spatialAnalysis.ts';
import { parseFacilityImportText } from './src/lib/facilityImporter.ts';
import type {
  AuditLogEntry,
  District,
  DistrictSummaryRow,
  Facility,
  FacilityType,
  OperationalStatus,
  SummaryStats,
  TpaProfile,
  VerificationStatus,
} from './src/types.ts';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.resolve(DATA_DIR, 'webgis_state.json');

interface PersistedState {
  facilities: Facility[];
  tpaProfiles: TpaProfile[];
  auditLogs: AuditLogEntry[];
  adminCred?: {
    username: string;
    salt: string;
    hash: string;
  } | null;
}

// Active Bearer tokens stored strictly in server memory (no localStorage on client).
const activeSessions = new Map<string, { username: string; createdAt: number; expiresAt: number }>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function safeEqualText(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getEnvAdminPasscode(): string | null {
  const val = (process.env.ADMIN_PASSCODE ?? '').trim();
  return val.length > 0 ? val : null;
}

function loadOrSeedState(): PersistedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (Array.isArray(parsed.facilities) && Array.isArray(parsed.tpaProfiles)) {
        return {
          facilities: annotateDuplicates(parsed.facilities),
          tpaProfiles: parsed.tpaProfiles,
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          adminCred: parsed.adminCred ?? null,
        };
      }
    }
  } catch {
    // Fall back to fresh deterministic seed if state file is unreadable
  }
  return {
    facilities: buildInitialFacilities(),
    tpaProfiles: structuredClone(TPA_PROFILES),
    auditLogs: [
      {
        id: 1,
        timestamp: new Date().toISOString(),
        actor: 'sistem',
        action: 'CREATE',
        target: 'Inisialisasi Data Awal',
        detail: '248 catatan fasilitas dimuat sesuai rekapitulasi DLH Kabupaten Cirebon (Lampiran 2–4).',
      },
    ],
    adminCred: null,
  };
}

const state: PersistedState = loadOrSeedState();

function persistState(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf-8');
    fs.renameSync(tmp, STATE_FILE);
  } catch {
    // Keep serving in memory if container filesystem is read-only
  }
}

function appendAudit(
  actor: string,
  action: AuditLogEntry['action'],
  target: string,
  detail: string
): void {
  const nextId = state.auditLogs.length > 0 ? Math.max(...state.auditLogs.map((l) => l.id)) + 1 : 1;
  state.auditLogs.unshift({
    id: nextId,
    timestamp: new Date().toISOString(),
    actor,
    action,
    target,
    detail,
  });
  if (state.auditLogs.length > 200) {
    state.auditLogs.length = 200;
  }
}

function computeDistrictsWithCoverage(): District[] {
  const gsSet = new Set(state.tpaProfiles[0]?.kecamatanLayananIds ?? []);
  const kdSet = new Set(state.tpaProfiles[1]?.kecamatanLayananIds ?? []);
  return CIREBON_DISTRICTS.map((d) => {
    const inGs = gsSet.has(d.id);
    const inKd = kdSet.has(d.id);
    const wilayahTpa: District['wilayahTpa'] =
      inGs && inKd ? 'Keduanya' : inGs ? 'Barat' : inKd ? 'Timur' : 'Belum Tercatat';
    return { ...d, wilayahTpa };
  });
}

function computeSummaryStats(): SummaryStats {
  const byJenis: SummaryStats['byJenis'] = {
    TPS: { total: 0, berkoordinat: 0, belum: 0 },
    TPST: { total: 0, berkoordinat: 0, belum: 0 },
    TPS3R: { total: 0, berkoordinat: 0, belum: 0 },
    TPA: { total: 0, berkoordinat: 0, belum: 0 },
    BANK_SAMPAH: { total: 0, berkoordinat: 0, belum: 0 },
  };

  let tps3rAktif = 0;
  let tps3rTidakAktif = 0;
  let bankAktif = 0;
  let bankVakum = 0;
  let bankNonaktif = 0;
  let bankTotalKg = 0;
  let bankNoKec = 0;
  let anomalyCount = 0;
  let dupCount = 0;

  for (const f of state.facilities) {
    const hasCoord = f.lat !== null && f.lng !== null;
    byJenis[f.jenis].total += 1;
    if (hasCoord) byJenis[f.jenis].berkoordinat += 1;
    else byJenis[f.jenis].belum += 1;

    if (f.jenis === 'TPS3R') {
      if (f.statusOperasional === 'Aktif') tps3rAktif += 1;
      else tps3rTidakAktif += 1;
    }
    if (f.jenis === 'BANK_SAMPAH') {
      if (f.statusOperasional === 'Aktif') bankAktif += 1;
      else if (f.statusOperasional === 'Vakum') bankVakum += 1;
      else bankNonaktif += 1;
      bankTotalKg += f.kapasitasKgBulan ?? 0;
      if (f.catatanAnomali?.includes('tidak ditulis eksplisit')) bankNoKec += 1;
    }
    if (f.statusVerifikasi === 'anomali_wilayah') anomalyCount += 1;
    if (f.isDuplikatKoordinat) dupCount += 1;
  }

  const totalCatatan = state.facilities.length;
  const totalBerkoordinat = Object.values(byJenis).reduce((s, b) => s + b.berkoordinat, 0);
  const utamaTotal = byJenis.TPS.total + byJenis.TPST.total + byJenis.TPS3R.total;
  const utamaBerkoordinat =
    byJenis.TPS.berkoordinat + byJenis.TPST.berkoordinat + byJenis.TPS3R.berkoordinat;

  const districts = computeDistrictsWithCoverage();
  const tpaOverlapCount = districts.filter((d) => d.wilayahTpa === 'Keduanya').length;
  const tpaUnassignedCount = districts.filter((d) => d.wilayahTpa === 'Belum Tercatat').length;

  return {
    totalCatatan,
    totalBerkoordinat,
    totalBelumBerkoordinat: totalCatatan - totalBerkoordinat,
    utamaTotal,
    utamaBerkoordinat,
    utamaBelumBerkoordinat: utamaTotal - utamaBerkoordinat,
    byJenis,
    tps3rStatus: { aktif: tps3rAktif, tidakAktif: tps3rTidakAktif },
    bankSampahStatus: {
      aktif: bankAktif,
      vakum: bankVakum,
      nonaktif: bankNonaktif,
      totalKgBulan: Number(bankTotalKg.toFixed(2)),
      tanpaKecamatan: bankNoKec,
    },
    anomalyCount,
    duplikatKoordinatCount: dupCount,
    tpaOverlapCount,
    tpaUnassignedCount,
  };
}

function computeDistrictSummaries(): DistrictSummaryRow[] {
  const districts = computeDistrictsWithCoverage();
  const gsSet = new Set(state.tpaProfiles[0]?.kecamatanLayananIds ?? []);
  const kdSet = new Set(state.tpaProfiles[1]?.kecamatanLayananIds ?? []);

  return districts.map((d) => {
    const items = state.facilities.filter((f) => f.kecamatanId === d.id);
    const tpaNames: string[] = [];
    if (gsSet.has(d.id)) tpaNames.push(state.tpaProfiles[0].nama);
    if (kdSet.has(d.id)) tpaNames.push(state.tpaProfiles[1].nama);

    const berkoordinat = items.filter((i) => i.lat !== null && i.lng !== null).length;
    return {
      districtId: d.id,
      nama: d.nama,
      tps: items.filter((i) => i.jenis === 'TPS').length,
      tpst: items.filter((i) => i.jenis === 'TPST').length,
      tps3r: items.filter((i) => i.jenis === 'TPS3R').length,
      tpa: items.filter((i) => i.jenis === 'TPA').length,
      bankSampah: items.filter((i) => i.jenis === 'BANK_SAMPAH').length,
      total: items.length,
      berkoordinat,
      belumBerkoordinat: items.length - berkoordinat,
      tpaNames,
      tpaCoverageStatus: d.wilayahTpa,
    };
  });
}

function issueSessionToken(username: string): string {
  const nonce = crypto.randomBytes(24).toString('hex');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${nonce}:${username}`)
    .digest('hex')
    .slice(0, 24);
  const token = `${nonce}.${sig}`;
  const now = Date.now();
  activeSessions.set(token, { username, createdAt: now, expiresAt: now + SESSION_TTL_MS });
  return token;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice('Bearer '.length).trim() || null;
}

function getAuthenticatedUser(req: Request): string | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return null;
  }
  return session.username;
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Sesi admin diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  (req as Request & { adminUser?: string }).adminUser = user;
  next();
}

function sanitizeCsvCell(val: string | number | null | undefined): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// Zod validation schemas
const facilityBodySchema = z.object({
  nama: z.string().trim().min(2).max(160),
  jenis: z.enum(['TPS', 'TPST', 'TPS3R', 'TPA', 'BANK_SAMPAH']),
  kecamatanId: z.number().int().positive().nullable(),
  desa: z.string().trim().max(120).default(''),
  alamat: z.string().trim().max(300).optional(),
  rawKoordinat: z.string().trim().max(120).default(''),
  statusOperasional: z.enum(['Aktif', 'Tidak Aktif', 'Vakum', 'Nonaktif', 'Belum Diketahui']),
  statusVerifikasi: z
    .enum(['terverifikasi', 'belum_terverifikasi', 'anomali_wilayah'])
    .default('belum_terverifikasi'),
  tahunDibangun: z.number().int().min(1980).max(2035).nullable().optional(),
  jenisSarana: z.string().trim().max(160).nullable().optional(),
  kapasitasKgBulan: z.number().min(0).max(1_000_000).nullable().optional(),
  catatanAnomali: z.string().trim().max(400).nullable().optional(),
  sumberData: z.string().trim().max(200).optional(),
});

const authClaimSchema = z.object({
  username: z.string().trim().min(3).max(40).default('admin_dlh'),
  password: z.string().min(6).max(128),
});

const authLoginSchema = z.object({
  password: z.string().min(1).max(128),
});

const tpaCoverageSchema = z.object({
  kecamatanIds: z.array(z.number().int().positive()),
});

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // --- AUTH ROUTES ---
  app.get('/api/auth/status', (req, res) => {
    const hasEnv = getEnvAdminPasscode() !== null;
    const hasClaim = Boolean(state.adminCred);
    const username = getAuthenticatedUser(req);
    res.json({
      configured: hasEnv || hasClaim,
      source: hasEnv ? 'env' : hasClaim ? 'claimed' : 'none',
      needsClaim: !hasEnv && !hasClaim,
      authenticated: username !== null,
      username,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    if (getEnvAdminPasscode() !== null || state.adminCred) {
      res.status(409).json({ error: 'Kredensial admin sudah dikonfigurasi. Silakan gunakan formulir masuk.' });
      return;
    }
    const parsed = authClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Nama pengguna minimal 3 karakter dan kata sandi minimal 6 karakter.' });
      return;
    }
    const { salt, hash } = hashPassword(parsed.data.password);
    state.adminCred = { username: parsed.data.username, salt, hash };
    appendAudit(parsed.data.username, 'AUTH', 'Setup Admin', 'Kata sandi admin pertama kali berhasil ditetapkan.');
    persistState();
    const token = issueSessionToken(parsed.data.username);
    res.status(201).json({ token, username: parsed.data.username });
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = authLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Kata sandi wajib diisi.' });
      return;
    }
    const envPass = getEnvAdminPasscode();
    let valid = false;
    let username = 'admin_dlh';
    if (envPass !== null) {
      valid = safeEqualText(parsed.data.password, envPass);
    } else if (state.adminCred) {
      const candidate = hashPassword(parsed.data.password, state.adminCred.salt);
      valid = safeEqualHex(candidate.hash, state.adminCred.hash);
      username = state.adminCred.username;
    } else {
      res.status(403).json({ error: 'Akun admin belum diklaim. Silakan buat kata sandi admin terlebih dahulu.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Kata sandi admin tidak sesuai.' });
      return;
    }
    const token = issueSessionToken(username);
    appendAudit(username, 'AUTH', 'Login Admin', 'Masuk ke panel administrasi WebGIS DLH.');
    persistState();
    res.json({ token, username });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) activeSessions.delete(token);
    res.json({ ok: true });
  });

  // --- PUBLIC READ & SPATIAL ANALYSIS ROUTES ---
  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      districts: computeDistrictsWithCoverage(),
      districtSummaries: computeDistrictSummaries(),
      tpaProfiles: state.tpaProfiles,
      boundary: CIREBON_BOUNDARY_POLYGON,
      summary: computeSummaryStats(),
      facilities: state.facilities,
    });
  });

  app.get('/api/facilities', (req, res) => {
    const { jenis, kecamatanId, statusVerifikasi, q, onlyCoordinated, onlyAnomaly } = req.query;
    let list = state.facilities;
    if (typeof jenis === 'string' && jenis !== 'ALL') {
      const set = new Set(jenis.split(','));
      list = list.filter((f) => set.has(f.jenis));
    }
    if (typeof kecamatanId === 'string' && kecamatanId !== 'ALL') {
      const id = Number(kecamatanId);
      if (Number.isFinite(id)) list = list.filter((f) => f.kecamatanId === id);
    }
    if (typeof statusVerifikasi === 'string' && statusVerifikasi !== 'ALL') {
      list = list.filter((f) => f.statusVerifikasi === statusVerifikasi);
    }
    if (onlyCoordinated === '1' || onlyCoordinated === 'true') {
      list = list.filter((f) => f.lat !== null && f.lng !== null);
    }
    if (onlyAnomaly === '1' || onlyAnomaly === 'true') {
      list = list.filter(
        (f) =>
          f.statusVerifikasi === 'anomali_wilayah' ||
          f.isDuplikatKoordinat ||
          f.formatKoordinat === 'DD_SPACE' ||
          f.formatKoordinat === 'DMS'
      );
    }
    if (typeof q === 'string' && q.trim().length > 0) {
      const term = q.trim().toLowerCase();
      list = list.filter(
        (f) =>
          f.nama.toLowerCase().includes(term) ||
          f.kode.toLowerCase().includes(term) ||
          f.kecamatanNama.toLowerCase().includes(term) ||
          f.desa.toLowerCase().includes(term)
      );
    }
    res.json({ total: list.length, facilities: list });
  });

  app.get('/api/summary', (_req, res) => {
    res.json({
      summary: computeSummaryStats(),
      districtSummaries: computeDistrictSummaries(),
    });
  });

  app.get('/api/tpa', (_req, res) => {
    res.json({
      tpaProfiles: state.tpaProfiles,
      districts: computeDistrictsWithCoverage(),
    });
  });

  app.get('/api/analysis', (req, res) => {
    const scenarioRaw = String(req.query.scenario ?? 'S2').toUpperCase();
    const scenario: 'S1' | 'S2' | 'S3' =
      scenarioRaw === 'S1' || scenarioRaw === 'S3' ? scenarioRaw : 'S2';
    const cellSizeRaw = Number(req.query.cellSizeM ?? 250);
    const cellSizeM = Number.isFinite(cellSizeRaw)
      ? Math.max(100, Math.min(500, cellSizeRaw))
      : 250;

    const typesParam = typeof req.query.types === 'string' ? req.query.types : 'TPS,TPST,TPS3R';
    const allowed: Set<FacilityType> = new Set(['TPS', 'TPST', 'TPS3R', 'TPA', 'BANK_SAMPAH']);
    const includedTypes = typesParam
      .split(',')
      .map((t) => t.trim().toUpperCase() as FacilityType)
      .filter((t) => allowed.has(t));

    const payload = runFullSpatialAnalysis(state.facilities, {
      scenario,
      cellSizeM,
      includedTypes: includedTypes.length > 0 ? includedTypes : ['TPS', 'TPST', 'TPS3R'],
      polygon: CIREBON_BOUNDARY_POLYGON,
      districts: computeDistrictsWithCoverage(),
    });
    res.json(payload);
  });

  app.get('/api/parse-coordinate', (req, res) => {
    const raw = typeof req.query.raw === 'string' ? req.query.raw : '';
    res.json(parseCoordinateString(raw));
  });

  app.get('/api/export/geojson', (_req, res) => {
    const features = state.facilities
      .filter((f) => f.lat !== null && f.lng !== null)
      .map((f) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [f.lng, f.lat],
        },
        properties: {
          id: f.id,
          kode: f.kode,
          nama: f.nama,
          jenis: f.jenis,
          kecamatan: f.kecamatanNama,
          desa: f.desa,
          status_operasional: f.statusOperasional,
          status_verifikasi: f.statusVerifikasi,
          format_koordinat: f.formatKoordinat,
          is_duplikat: f.isDuplikatKoordinat,
          utm_easting_32749: f.utmEasting,
          utm_northing_32749: f.utmNorthing,
        },
      }));
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fasilitas_persampahan_cirebon.geojson"');
    res.json({
      type: 'FeatureCollection',
      name: 'fasilitas_persampahan_kab_cirebon',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
      features,
    });
  });

  app.get('/api/export/csv', (_req, res) => {
    const headers = [
      'kode',
      'nama',
      'jenis',
      'kecamatan',
      'desa',
      'koordinat_sumber',
      'lat_wgs84',
      'lng_wgs84',
      'utm_easting_32749',
      'utm_northing_32749',
      'format_koordinat',
      'status_operasional',
      'status_verifikasi',
      'duplikat_koordinat',
      'catatan_anomali',
    ];
    const lines = [
      headers.join(','),
      ...state.facilities.map((f) =>
        [
          f.kode,
          f.nama,
          f.jenis,
          f.kecamatanNama,
          f.desa,
          f.rawKoordinat,
          f.lat ?? '',
          f.lng ?? '',
          f.utmEasting ?? '',
          f.utmNorthing ?? '',
          f.formatKoordinat,
          f.statusOperasional,
          f.statusVerifikasi,
          f.isDuplikatKoordinat ? 'Ya' : 'Tidak',
          f.catatanAnomali ?? '',
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fasilitas_persampahan_cirebon.csv"');
    res.send(lines.join('\n'));
  });

  // --- PROTECTED ADMIN ROUTES ---
  app.get('/api/audit-logs', requireAuth, (_req, res) => {
    res.json({ logs: state.auditLogs });
  });

  app.post('/api/facilities', requireAuth, (req, res) => {
    const parsed = facilityBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data fasilitas tidak valid.', issues: parsed.error.issues });
      return;
    }
    const body = parsed.data;
    const coord = parseCoordinateString(body.rawKoordinat);
    if (coord.errors.length > 0) {
      res.status(400).json({ error: coord.errors[0] });
      return;
    }

    const district = CIREBON_DISTRICTS.find((d) => d.id === body.kecamatanId) ?? null;
    const nextId = state.facilities.length > 0 ? Math.max(...state.facilities.map((f) => f.id)) + 1 : 1;
    const countType = state.facilities.filter((f) => f.jenis === body.jenis).length + 1;
    const prefix = body.jenis === 'BANK_SAMPAH' ? 'BS' : body.jenis;
    const now = new Date().toISOString();

    const newFacility: Facility = {
      id: nextId,
      kode: `${prefix}-${String(countType).padStart(3, '0')}`,
      nama: body.nama,
      jenis: body.jenis,
      kecamatanId: district?.id ?? null,
      kecamatanNama: district?.nama ?? 'Belum Tercantum',
      desa: body.desa,
      alamat: body.alamat,
      rawKoordinat: body.rawKoordinat,
      lat: coord.lat,
      lng: coord.lng,
      utmEasting: coord.utmEasting,
      utmNorthing: coord.utmNorthing,
      formatKoordinat: coord.format,
      statusOperasional: body.statusOperasional as OperationalStatus,
      statusVerifikasi: body.statusVerifikasi as VerificationStatus,
      tahunDibangun: body.tahunDibangun ?? null,
      jenisSarana: body.jenisSarana ?? null,
      kapasitasKgBulan: body.kapasitasKgBulan ?? null,
      catatanAnomali: body.catatanAnomali ?? (coord.warnings[0] || null),
      sumberData: body.sumberData ?? 'Input Admin WebGIS DLH',
      dalamBatasCirebon:
        coord.lat !== null && coord.lng !== null
          ? isPointInCirebonPolygon(coord.lat, coord.lng, CIREBON_BOUNDARY_POLYGON)
          : false,
      isDuplikatKoordinat: false,
      createdAt: now,
      updatedAt: now,
    };

    state.facilities = annotateDuplicates([newFacility, ...state.facilities]);
    const actor = (req as Request & { adminUser?: string }).adminUser ?? 'admin_dlh';
    appendAudit(
      actor,
      'CREATE',
      newFacility.nama,
      `Menambahkan ${newFacility.jenis} di ${newFacility.kecamatanNama} (${newFacility.formatKoordinat}).`
    );
    persistState();
    res.status(201).json({
      facility: state.facilities.find((f) => f.id === newFacility.id),
      summary: computeSummaryStats(),
    });
  });

  app.put('/api/facilities/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const idx = state.facilities.findIndex((f) => f.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data fasilitas tidak ditemukan.' });
      return;
    }
    const parsed = facilityBodySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Perubahan data tidak valid.', issues: parsed.error.issues });
      return;
    }
    const current = state.facilities[idx];
    const body = parsed.data;
    const rawKoordinat = body.rawKoordinat !== undefined ? body.rawKoordinat : current.rawKoordinat;
    const coord = parseCoordinateString(rawKoordinat);
    if (coord.errors.length > 0) {
      res.status(400).json({ error: coord.errors[0] });
      return;
    }

    const kecId = body.kecamatanId !== undefined ? body.kecamatanId : current.kecamatanId;
    const district = CIREBON_DISTRICTS.find((d) => d.id === kecId) ?? null;

    const updated: Facility = {
      ...current,
      nama: body.nama ?? current.nama,
      jenis: body.jenis ?? current.jenis,
      kecamatanId: district?.id ?? null,
      kecamatanNama: district?.nama ?? 'Belum Tercantum',
      desa: body.desa ?? current.desa,
      alamat: body.alamat !== undefined ? body.alamat : current.alamat,
      rawKoordinat,
      lat: coord.lat,
      lng: coord.lng,
      utmEasting: coord.utmEasting,
      utmNorthing: coord.utmNorthing,
      formatKoordinat: coord.format,
      statusOperasional: (body.statusOperasional as OperationalStatus) ?? current.statusOperasional,
      statusVerifikasi: (body.statusVerifikasi as VerificationStatus) ?? current.statusVerifikasi,
      tahunDibangun: body.tahunDibangun !== undefined ? body.tahunDibangun : current.tahunDibangun,
      jenisSarana: body.jenisSarana !== undefined ? body.jenisSarana : current.jenisSarana,
      kapasitasKgBulan:
        body.kapasitasKgBulan !== undefined ? body.kapasitasKgBulan : current.kapasitasKgBulan,
      catatanAnomali: body.catatanAnomali !== undefined ? body.catatanAnomali : current.catatanAnomali,
      dalamBatasCirebon:
        coord.lat !== null && coord.lng !== null
          ? isPointInCirebonPolygon(coord.lat, coord.lng, CIREBON_BOUNDARY_POLYGON)
          : false,
      updatedAt: new Date().toISOString(),
    };

    const nextList = [...state.facilities];
    nextList[idx] = updated;
    state.facilities = annotateDuplicates(nextList);

    const actor = (req as Request & { adminUser?: string }).adminUser ?? 'admin_dlh';
    const actionType: AuditLogEntry['action'] =
      current.statusVerifikasi === 'anomali_wilayah' && updated.statusVerifikasi === 'terverifikasi'
        ? 'FIX_ANOMALY'
        : 'UPDATE';
    appendAudit(
      actor,
      actionType,
      updated.nama,
      `Memperbarui ${updated.kode} (${updated.kecamatanNama}, status: ${updated.statusVerifikasi}).`
    );
    persistState();
    res.json({
      facility: state.facilities.find((f) => f.id === id),
      summary: computeSummaryStats(),
    });
  });

  app.delete('/api/facilities/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const target = state.facilities.find((f) => f.id === id);
    if (!target) {
      res.status(404).json({ error: 'Data fasilitas tidak ditemukan.' });
      return;
    }
    state.facilities = annotateDuplicates(state.facilities.filter((f) => f.id !== id));
    const actor = (req as Request & { adminUser?: string }).adminUser ?? 'admin_dlh';
    appendAudit(actor, 'DELETE', target.nama, `Menghapus ${target.kode} (${target.jenis}).`);
    persistState();
    res.json({ ok: true, summary: computeSummaryStats() });
  });

  app.post('/api/facilities/import/preview', requireAuth, (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const rows = parseFacilityImportText(text, CIREBON_DISTRICTS, state.facilities);
    res.json({ rows });
  });

  app.post('/api/facilities/import/commit', requireAuth, (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const skipDuplicates = req.body?.skipDuplicates !== false;
    const rows = parseFacilityImportText(text, CIREBON_DISTRICTS, state.facilities);

    let maxId = state.facilities.length > 0 ? Math.max(...state.facilities.map((f) => f.id)) : 0;
    const added: Facility[] = [];
    const now = new Date().toISOString();

    for (const r of rows) {
      if (!r.isValid || r.jenis === 'UNKNOWN') continue;
      if (skipDuplicates && r.isDuplicate) continue;
      const dist = CIREBON_DISTRICTS.find(
        (d) => d.nama.toLowerCase() === r.kecamatanResolved.toLowerCase()
      );
      const coord = parseCoordinateString(r.rawKoordinat);
      maxId += 1;
      const prefix = r.jenis === 'BANK_SAMPAH' ? 'BS' : r.jenis;
      added.push({
        id: maxId,
        kode: `${prefix}-IMP-${String(maxId).padStart(3, '0')}`,
        nama: r.nama,
        jenis: r.jenis,
        kecamatanId: dist?.id ?? null,
        kecamatanNama: dist?.nama ?? (r.kecamatanResolved || 'Belum Tercantum'),
        desa: r.desaResolved,
        rawKoordinat: r.rawKoordinat,
        lat: coord.lat,
        lng: coord.lng,
        utmEasting: coord.utmEasting,
        utmNorthing: coord.utmNorthing,
        formatKoordinat: coord.format,
        statusOperasional: r.statusOperasional,
        statusVerifikasi:
          r.isAnomalySwapped || r.isAnomalyWrongDistrict
            ? 'anomali_wilayah'
            : 'belum_terverifikasi',
        catatanAnomali: r.warnings.length > 0 ? r.warnings.join(' | ') : null,
        sumberData: 'Impor Massal CSV Admin DLH',
        dalamBatasCirebon:
          coord.lat !== null && coord.lng !== null
            ? isPointInCirebonPolygon(coord.lat, coord.lng, CIREBON_BOUNDARY_POLYGON)
            : false,
        isDuplikatKoordinat: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (added.length > 0) {
      state.facilities = annotateDuplicates([...added, ...state.facilities]);
      const actor = (req as Request & { adminUser?: string }).adminUser ?? 'admin_dlh';
      appendAudit(
        actor,
        'IMPORT',
        `Impor CSV (${added.length} baris)`,
        `Berhasil mengimpor ${added.length} fasilitas baru (${skipDuplicates ? 'duplikat dilewati' : 'termasuk duplikat'}).`
      );
      persistState();
    }

    res.status(201).json({
      importedCount: added.length,
      summary: computeSummaryStats(),
    });
  });

  app.put('/api/tpa/:id/coverage', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const tpa = state.tpaProfiles.find((t) => t.id === id);
    if (!tpa) {
      res.status(404).json({ error: 'Profil TPA tidak ditemukan.' });
      return;
    }
    const parsed = tpaCoverageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Daftar kecamatan layanan tidak valid.' });
      return;
    }
    const validIds = parsed.data.kecamatanIds.filter((kId) =>
      CIREBON_DISTRICTS.some((d) => d.id === kId)
    );
    const uniqueIds = Array.from(new Set(validIds));
    tpa.kecamatanLayananIds = uniqueIds;
    tpa.kecamatanLayananNama = uniqueIds
      .map((kId) => CIREBON_DISTRICTS.find((d) => d.id === kId)?.nama)
      .filter((n): n is string => Boolean(n));

    const actor = (req as Request & { adminUser?: string }).adminUser ?? 'admin_dlh';
    appendAudit(
      actor,
      'UPDATE',
      `Wilayah Layanan ${tpa.nama}`,
      `Memperbarui relasi many-to-many menjadi ${uniqueIds.length} kecamatan.`
    );
    persistState();
    res.json({
      tpaProfiles: state.tpaProfiles,
      districts: computeDistrictsWithCoverage(),
      summary: computeSummaryStats(),
    });
  });

  // Mount Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WebGIS Persampahan Kabupaten Cirebon berjalan di http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
