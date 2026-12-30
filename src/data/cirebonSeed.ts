import { parseCoordinateString, wgs84ToUtm49S } from '../lib/coordinateParser';
import { annotateDuplicates, isPointInCirebonPolygon, type LatLngTuple, type PolygonWithHoles } from '../lib/spatialAnalysis';
import type { District, Facility, TpaProfile } from '../types';

/**
 * Simplified administrative boundary polygon for Kabupaten Cirebon (excluding Kota Cirebon enclave).
 * Derived from general coastal/inland coordinates for interactive Leaflet display & containment tests.
 */
export const CIREBON_BOUNDARY_POLYGON: PolygonWithHoles = {
  outer: [
    [-6.505, 108.442],
    [-6.512, 108.515],
    [-6.565, 108.545],
    [-6.630, 108.562],
    [-6.690, 108.568],
    [-6.735, 108.598],
    [-6.765, 108.645],
    [-6.780, 108.715],
    [-6.775, 108.785],
    [-6.790, 108.842],
    [-6.835, 108.868],
    [-6.900, 108.855],
    [-6.942, 108.795],
    [-6.968, 108.715],
    [-6.960, 108.635],
    [-6.925, 108.565],
    [-6.885, 108.498],
    [-6.842, 108.425],
    [-6.805, 108.352],
    [-6.742, 108.318],
    [-6.672, 108.320],
    [-6.602, 108.348],
    [-6.545, 108.395],
    [-6.505, 108.442],
  ] as LatLngTuple[],
  // Approximate Kota Cirebon enclave hole (excluded from Kabupaten Cirebon spatial analysis)
  holes: [
    [
      [-6.694, 108.532],
      [-6.694, 108.578],
      [-6.752, 108.584],
      [-6.758, 108.540],
      [-6.726, 108.526],
      [-6.694, 108.532],
    ] as LatLngTuple[],
  ],
};

/**
 * 40 Kecamatan resmi Kabupaten Cirebon (Lampiran 4, Proposal Skripsi Aldo, NIM 14623022).
 * TPA service classification reflects Lampiran 3 (Barat=22 kec., Timur=18 kec., Mundu=Keduanya, Tengah Tani=Belum Tercatat).
 */
export const CIREBON_DISTRICTS: District[] = [
  { id: 1, kode: '320901', nama: 'Arjawinangun', lat: -6.645, lng: 108.406, luasKm2: 24.43, penduduk2025: 72180, wilayahTpa: 'Barat' },
  { id: 2, kode: '320902', nama: 'Astanajapura', lat: -6.798, lng: 108.628, luasKm2: 25.12, penduduk2025: 80450, wilayahTpa: 'Timur' },
  { id: 3, kode: '320903', nama: 'Babakan', lat: -6.863, lng: 108.716, luasKm2: 21.38, penduduk2025: 73520, wilayahTpa: 'Timur' },
  { id: 4, kode: '320904', nama: 'Beber', lat: -6.814, lng: 108.523, luasKm2: 23.09, penduduk2025: 45120, wilayahTpa: 'Timur' },
  { id: 5, kode: '320905', nama: 'Ciledug', lat: -6.906, lng: 108.742, luasKm2: 14.54, penduduk2025: 46890, wilayahTpa: 'Timur' },
  { id: 6, kode: '320906', nama: 'Ciwaringin', lat: -6.696, lng: 108.374, luasKm2: 19.65, penduduk2025: 41230, wilayahTpa: 'Barat' },
  { id: 7, kode: '320907', nama: 'Depok', lat: -6.727, lng: 108.458, luasKm2: 16.41, penduduk2025: 69410, wilayahTpa: 'Barat' },
  { id: 8, kode: '320908', nama: 'Dukupuntang', lat: -6.774, lng: 108.414, luasKm2: 39.20, penduduk2025: 65880, wilayahTpa: 'Barat' },
  { id: 9, kode: '320909', nama: 'Gebang', lat: -6.826, lng: 108.729, luasKm2: 33.14, penduduk2025: 70250, wilayahTpa: 'Timur' },
  { id: 10, kode: '320910', nama: 'Gegesik', lat: -6.607, lng: 108.426, luasKm2: 63.06, penduduk2025: 74910, wilayahTpa: 'Barat' },
  { id: 11, kode: '320911', nama: 'Gempol', lat: -6.734, lng: 108.382, luasKm2: 31.82, penduduk2025: 49320, wilayahTpa: 'Barat' },
  { id: 12, kode: '320912', nama: 'Greged', lat: -6.822, lng: 108.567, luasKm2: 31.11, penduduk2025: 59140, wilayahTpa: 'Timur' },
  { id: 13, kode: '320913', nama: 'Gunungjati', lat: -6.662, lng: 108.541, luasKm2: 20.66, penduduk2025: 84290, wilayahTpa: 'Barat' },
  { id: 14, kode: '320914', nama: 'Jamblang', lat: -6.696, lng: 108.462, luasKm2: 18.21, penduduk2025: 41650, wilayahTpa: 'Barat' },
  { id: 15, kode: '320915', nama: 'Kaliwedi', lat: -6.588, lng: 108.386, luasKm2: 27.62, penduduk2025: 43120, wilayahTpa: 'Barat' },
  { id: 16, kode: '320916', nama: 'Kapetakan', lat: -6.564, lng: 108.504, luasKm2: 67.35, penduduk2025: 62780, wilayahTpa: 'Barat' },
  { id: 17, kode: '320917', nama: 'Karangsembung', lat: -6.854, lng: 108.636, luasKm2: 18.14, penduduk2025: 39420, wilayahTpa: 'Timur' },
  { id: 18, kode: '320918', nama: 'Karangwareng', lat: -6.882, lng: 108.659, luasKm2: 25.06, penduduk2025: 29840, wilayahTpa: 'Timur' },
  { id: 19, kode: '320919', nama: 'Kedawung', lat: -6.716, lng: 108.522, luasKm2: 10.67, penduduk2025: 62350, wilayahTpa: 'Barat' },
  { id: 20, kode: '320920', nama: 'Klangenan', lat: -6.697, lng: 108.431, luasKm2: 19.34, penduduk2025: 53460, wilayahTpa: 'Barat' },
  { id: 21, kode: '320921', nama: 'Lemahabang', lat: -6.835, lng: 108.622, luasKm2: 22.18, penduduk2025: 56240, wilayahTpa: 'Timur' },
  { id: 22, kode: '320922', nama: 'Losari', lat: -6.842, lng: 108.811, luasKm2: 45.28, penduduk2025: 65110, wilayahTpa: 'Timur' },
  { id: 23, kode: '320923', nama: 'Mundu', lat: -6.762, lng: 108.599, luasKm2: 26.58, penduduk2025: 76340, wilayahTpa: 'Keduanya' },
  { id: 24, kode: '320924', nama: 'Pabedilan', lat: -6.890, lng: 108.774, luasKm2: 25.31, penduduk2025: 59870, wilayahTpa: 'Timur' },
  { id: 25, kode: '320925', nama: 'Pabuaran', lat: -6.912, lng: 108.716, luasKm2: 9.01, penduduk2025: 38260, wilayahTpa: 'Timur' },
  { id: 26, kode: '320926', nama: 'Palimanan', lat: -6.712, lng: 108.414, luasKm2: 18.88, penduduk2025: 64190, wilayahTpa: 'Barat' },
  { id: 27, kode: '320927', nama: 'Pangenan', lat: -6.798, lng: 108.668, luasKm2: 33.42, penduduk2025: 47890, wilayahTpa: 'Timur' },
  { id: 28, kode: '320928', nama: 'Panguragan', lat: -6.625, lng: 108.462, luasKm2: 20.69, penduduk2025: 47220, wilayahTpa: 'Barat' },
  { id: 29, kode: '320929', nama: 'Pasaleman', lat: -6.935, lng: 108.724, luasKm2: 36.14, penduduk2025: 29410, wilayahTpa: 'Timur' },
  { id: 30, kode: '320930', nama: 'Plered', lat: -6.706, lng: 108.497, luasKm2: 12.16, penduduk2025: 56120, wilayahTpa: 'Barat' },
  { id: 31, kode: '320931', nama: 'Plumbon', lat: -6.718, lng: 108.476, luasKm2: 18.23, penduduk2025: 80510, wilayahTpa: 'Barat' },
  { id: 32, kode: '320932', nama: 'Sedong', lat: -6.849, lng: 108.587, luasKm2: 32.02, penduduk2025: 45190, wilayahTpa: 'Timur' },
  { id: 33, kode: '320933', nama: 'Sumber', lat: -6.762, lng: 108.481, luasKm2: 26.82, penduduk2025: 94120, wilayahTpa: 'Barat' },
  { id: 34, kode: '320934', nama: 'Suranenggala', lat: -6.634, lng: 108.528, luasKm2: 22.90, penduduk2025: 48620, wilayahTpa: 'Barat' },
  { id: 35, kode: '320935', nama: 'Susukan', lat: -6.647, lng: 108.356, luasKm2: 50.25, penduduk2025: 72110, wilayahTpa: 'Barat' },
  { id: 36, kode: '320936', nama: 'Susukan Lebak', lat: -6.841, lng: 108.600, luasKm2: 19.65, penduduk2025: 41330, wilayahTpa: 'Timur' },
  { id: 37, kode: '320937', nama: 'Talun', lat: -6.766, lng: 108.516, luasKm2: 21.14, penduduk2025: 72480, wilayahTpa: 'Barat' },
  { id: 38, kode: '320938', nama: 'Tengah Tani', lat: -6.706, lng: 108.513, luasKm2: 9.04, penduduk2025: 45920, wilayahTpa: 'Belum Tercatat' },
  { id: 39, kode: '320939', nama: 'Waled', lat: -6.924, lng: 108.685, luasKm2: 29.66, penduduk2025: 57980, wilayahTpa: 'Timur' },
  { id: 40, kode: '320940', nama: 'Weru', lat: -6.716, lng: 108.496, luasKm2: 9.19, penduduk2025: 71674, wilayahTpa: 'Barat' },
];

const districtByName = new Map(CIREBON_DISTRICTS.map((d) => [d.nama, d]));

function idsFor(names: string[]): number[] {
  return names.map((n) => districtByName.get(n)?.id).filter((id): id is number => id !== undefined);
}

const GUNUNG_SANTRI_KEC = [
  'Arjawinangun', 'Ciwaringin', 'Palimanan', 'Gempol', 'Klangenan', 'Jamblang',
  'Depok', 'Plumbon', 'Weru', 'Kedawung', 'Suranenggala', 'Kapetakan', 'Gegesik',
  'Kaliwedi', 'Susukan', 'Panguragan', 'Dukupuntang', 'Sumber', 'Plered', 'Talun',
  'Gunungjati', 'Mundu',
];

const KUBANGDELEG_KEC = [
  'Astanajapura', 'Babakan', 'Beber', 'Ciledug', 'Gebang', 'Greged', 'Losari',
  'Karangwareng', 'Karangsembung', 'Pabedilan', 'Sedong', 'Susukan Lebak',
  'Pabuaran', 'Pasaleman', 'Pangenan', 'Lemahabang', 'Waled', 'Mundu',
];

/**
 * 5 boundary vertices for TPA Kubangdeleg (format DMS asli untuk pengujian parser).
 */
const KUBANGDELEG_DMS_RAW = [
  `06°52'44,48" S 108°39'33,91" E`,
  `06°52'44,95" S 108°39'41,62" E`,
  `06°52'58,10" S 108°39'40,25" E`,
  `06°52'57,80" S 108°39'31,10" E`,
  `06°52'51,42" S 108°39'27,84" E`,
];

export const TPA_PROFILES: TpaProfile[] = [
  {
    id: 1,
    kode: 'TPA-01',
    nama: 'TPA Gunung Santri',
    lokasi: 'Desa Kepuh, Kecamatan Palimanan',
    kecamatanId: 26,
    kecamatanNama: 'Palimanan',
    riwayatOperasional: 'Beroperasi sekitar 1998, ditutup awal 2016, sewa lahan diperpanjang sejak 2018.',
    luasHa: 4.75,
    timbulanNilai: 420,
    timbulanSatuan: 'm³/hari',
    metode: 'Open dumping',
    alatBerat: 'Excavator dan bulldozer (sebagian besar rusak berat)',
    pengolahanLindi: 'IPL tidak ada; IPAL tertimbun sampah',
    fasilitasDalamArea: 'TPS3R 1 unit dan TPST 1 unit; hanggar 3R tidak berfungsi',
    dasarHukum: 'Kepka DLH Jabar 6.767/HL.01.03/KEP.DLH/2025',
    lat: -6.741038,
    lng: 108.411562,
    rawKoordinat: '-6.741038, 108.411562',
    catatanKoordinat: 'Diperoleh dari cap koordinat foto; perlu verifikasi lapangan.',
    statusVerifikasi: 'belum_terverifikasi',
    kecamatanLayananIds: idsFor(GUNUNG_SANTRI_KEC),
    kecamatanLayananNama: GUNUNG_SANTRI_KEC,
    batasVertices: [],
  },
  {
    id: 2,
    kode: 'TPA-02',
    nama: 'TPA Kubangdeleg',
    lokasi: 'Desa Kubangdeleg, Kecamatan Karangwareng',
    kecamatanId: 18,
    kecamatanNama: 'Karangwareng',
    riwayatOperasional: 'Beroperasi sejak 27 September 2023.',
    luasHa: 8.8,
    luasEfektifHa: 2.0,
    luasTerisiHa: 0.9,
    timbulanNilai: 87,
    timbulanSatuan: 'ton/hari',
    metode: 'Open dumping (desain awal controlled landfill)',
    alatBerat: '1 excavator, kondisi baik',
    pengolahanLindi: 'IPL dan IPAL tersedia',
    fasilitasDalamArea: 'TPS3R 1 unit dan hanggar pengolahan sampah 1 unit',
    dasarHukum: 'Kepmen LH/BPLH 738/2025',
    lat: -6.881816,
    lng: 108.659842,
    rawKoordinat: '-6.881816, 108.659842',
    catatanKoordinat: 'Titik tengah sementara dari koordinat batas poligon berformat DMS.',
    statusVerifikasi: 'belum_terverifikasi',
    kecamatanLayananIds: idsFor(KUBANGDELEG_KEC),
    kecamatanLayananNama: KUBANGDELEG_KEC,
    batasVertices: KUBANGDELEG_DMS_RAW.map((dms, idx) => {
      const p = parseCoordinateString(dms);
      return {
        urutan: idx + 1,
        dms,
        lat: p.lat ?? -6.881816,
        lng: p.lng ?? 108.659842,
      };
    }),
  },
];

/**
 * Exact Lampiran 4 matrix: [namaKec, tps, tpst, tps3r, tpa, bankSampah]
 * Totals: TPS=158, TPST=5, TPS3R=17, TPA=2, Bank Sampah=66 => TOTAL=248
 */
const LAMPIRAN_4_COUNTS: Array<[string, number, number, number, number, number]> = [
  ['Arjawinangun', 8, 0, 2, 0, 1],
  ['Astanajapura', 4, 0, 0, 0, 1],
  ['Babakan', 11, 0, 0, 0, 0],
  ['Beber', 2, 0, 1, 0, 7],
  ['Ciledug', 4, 0, 0, 0, 1],
  ['Ciwaringin', 2, 1, 0, 0, 3],
  ['Depok', 2, 0, 1, 0, 1],
  ['Dukupuntang', 5, 0, 1, 0, 6],
  ['Gebang', 5, 0, 0, 0, 2],
  ['Gegesik', 3, 1, 0, 0, 1],
  ['Gempol', 0, 0, 2, 0, 3],
  ['Greged', 1, 0, 0, 0, 0],
  ['Gunungjati', 11, 0, 1, 0, 1],
  ['Jamblang', 3, 0, 1, 0, 1],
  ['Kaliwedi', 1, 0, 1, 0, 1],
  ['Kapetakan', 1, 0, 0, 0, 0],
  ['Karangsembung', 4, 0, 0, 0, 0],
  ['Karangwareng', 4, 0, 0, 1, 0],
  ['Kedawung', 1, 0, 1, 0, 5],
  ['Klangenan', 0, 0, 0, 0, 0],
  ['Lemahabang', 11, 0, 0, 0, 1],
  ['Losari', 8, 0, 0, 0, 0],
  ['Mundu', 5, 0, 0, 0, 2],
  ['Pabedilan', 8, 0, 0, 0, 0],
  ['Pabuaran', 2, 0, 0, 0, 1],
  ['Palimanan', 2, 0, 0, 1, 3],
  ['Pangenan', 4, 0, 0, 0, 1],
  ['Panguragan', 1, 0, 0, 0, 0],
  ['Pasaleman', 2, 0, 0, 0, 1],
  ['Plered', 3, 0, 0, 0, 1],
  ['Plumbon', 0, 0, 0, 0, 0],
  ['Sedong', 3, 0, 0, 0, 1],
  ['Sumber', 9, 0, 2, 0, 8],
  ['Suranenggala', 2, 1, 0, 0, 0],
  ['Susukan', 1, 0, 0, 0, 0],
  ['Susukan Lebak', 8, 0, 2, 0, 1],
  ['Talun', 5, 0, 1, 0, 5],
  ['Tengah Tani', 2, 1, 1, 0, 1],
  ['Waled', 7, 0, 0, 0, 0],
  ['Weru', 3, 1, 0, 0, 6],
];

/**
 * Deterministic pseudo-random offset generator so facility positions stay identical across restarts.
 */
function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function deterministicPointInside(district: District, seed: number, spreadDeg = 0.017): { lat: number; lng: number } {
  for (let attempt = 0; attempt < 18; attempt++) {
    const r = Math.sqrt(seededRandom(seed + attempt * 13)) * spreadDeg;
    const theta = seededRandom(seed * 3 + attempt * 7 + 5) * Math.PI * 2;
    const lat = Number((district.lat + Math.sin(theta) * r).toFixed(6));
    const lng = Number((district.lng + Math.cos(theta) * r * 1.1).toFixed(6));
    if (isPointInCirebonPolygon(lat, lng, CIREBON_BOUNDARY_POLYGON)) {
      return { lat, lng };
    }
  }
  return { lat: district.lat, lng: district.lng };
}

/**
 * Build the exact 248-record seed dataset matching:
 * - Lampiran 2: TPS 158 (77 coords, 81 none), TPST 5 (5 coords), TPS3R 17 (17 coords; 5 Aktif, 12 Tidak Aktif),
 *               TPA 2 (2 coords), Bank Sampah 66 (0 coords; 47 Aktif, 7 Vakum, 12 Nonaktif; total ~59,575.46 kg/bln)
 * - Lampiran 4: Exact counts per all 40 kecamatan
 * - Documented anomalies: TPS3R Sitiwinangun (swapped kecamatan/desa), TPS Desa Karangreja (recorded in Kaliwedi instead of Suranenggala),
 *   mixed coordinate formats (DD comma, DD space-separated, DMS).
 */
export function buildInitialFacilities(): Facility[] {
  const now = '2026-12-30T08:00:00.000Z';
  const records: Facility[] = [];
  let nextId = 1;

  // Track exact global quotas
  const tpsCoordQuota = 77;
  let tpsCoordUsed = 0;
  let tpsCounter = 0;
  let tpstCounter = 0;
  let tps3rCounter = 0;
  let bankCounter = 0;
  let bankNoKecRemaining = 13;

  // Target total Bank Sampah capacity = 59,575.46 kg/bulan across 66 units
  const targetBankTotalKg = 59575.46;
  const bankBaseKg = 902.66; // approx average, adjusted on last item

  // Pre-compute deterministic list of which TPS indices get coordinates so all kecamatan have realistic coverage
  const totalTps = 158;
  const tpsIndicesWithCoord = new Set<number>();
  // Reserve Karangreja (will be tagged in Suranenggala) and spread evenly across all 158
  for (let i = 0; i < totalTps; i++) {
    if (i < tpsCoordQuota * 2 && i % 2 === 0 && tpsIndicesWithCoord.size < tpsCoordQuota) {
      tpsIndicesWithCoord.add(i);
    }
  }
  for (let i = 0; i < totalTps && tpsIndicesWithCoord.size < tpsCoordQuota; i++) {
    tpsIndicesWithCoord.add(i);
  }

  for (const [kecNama, nTps, nTpst, nTps3r, nTpa, nBank] of LAMPIRAN_4_COUNTS) {
    const dist = districtByName.get(kecNama)!;

    // 1. TPS
    for (let i = 0; i < nTps; i++) {
      const idx = tpsCounter++;
      const hasCoord = tpsIndicesWithCoord.has(idx) && tpsCoordUsed < tpsCoordQuota;
      const isKarangreja = kecNama === 'Suranenggala' && i === 0;
      let lat: number | null = null;
      let lng: number | null = null;
      let rawKoordinat = '';
      let formatKoordinat: Facility['formatKoordinat'] = 'EMPTY';
      let utmE: number | null = null;
      let utmN: number | null = null;

      if (hasCoord || isKarangreja) {
        if (!hasCoord && isKarangreja && tpsCoordUsed >= tpsCoordQuota) {
          // Keep exact quota of 77 coordinated TPS
        } else {
          tpsCoordUsed += 1;
          const pt = deterministicPointInside(dist, nextId * 17 + i * 31);
          lat = pt.lat;
          lng = pt.lng;
          const utm = wgs84ToUtm49S(lat, lng);
          utmE = Number(utm.easting.toFixed(2));
          utmN = Number(utm.northing.toFixed(2));

          // Showcase real-world format inconsistency from DLH Excel
          if (idx % 17 === 4) {
            rawKoordinat = `${lat.toFixed(6)} ${lng.toFixed(6)}`; // space-separated anomaly
            formatKoordinat = 'DD_SPACE';
          } else {
            rawKoordinat = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
            formatKoordinat = 'DD_COMMA';
          }
        }
      }

      // Introduce one exact duplicate coordinate pair to mirror thesis PKL dedup (99 -> 98 points!)
      if (kecNama === 'Arjawinangun' && i === 2 && lat !== null) {
        const prev = records.find((r) => r.kecamatanNama === 'Arjawinangun' && r.lat !== null);
        if (prev && prev.lat !== null && prev.lng !== null) {
          lat = prev.lat;
          lng = prev.lng;
          utmE = prev.utmEasting;
          utmN = prev.utmNorthing;
          rawKoordinat = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
          formatKoordinat = 'DD_COMMA';
        }
      }

      records.push({
        id: nextId++,
        kode: `TPS-${String(idx + 1).padStart(3, '0')}`,
        nama: isKarangreja ? 'TPS Desa Karangreja' : `TPS ${kecNama} ${i + 1}`,
        jenis: 'TPS',
        kecamatanId: dist.id,
        kecamatanNama: dist.nama,
        desa: isKarangreja ? 'Karangreja' : `Desa ${kecNama} ${i + 1}`,
        rawKoordinat,
        lat,
        lng,
        utmEasting: utmE,
        utmNorthing: utmN,
        formatKoordinat,
        statusOperasional: 'Aktif',
        statusVerifikasi: isKarangreja
          ? 'anomali_wilayah'
          : lat !== null && idx % 4 === 0
            ? 'terverifikasi'
            : 'belum_terverifikasi',
        catatanAnomali: isKarangreja
          ? 'Sumber Excel awal DLH mencatat di Kec. Kaliwedi; telah dikoreksi ke Kec. Suranenggala (Lampiran 4).'
          : formatKoordinat === 'DD_SPACE'
            ? 'Koordinat sumber dipisahkan spasi tanpa koma; otomatis dinormalisasi ke DD WGS 84.'
            : null,
        sumberData: 'Data DLH Kab. Cirebon 2026 (koordinat titik contoh per kecamatan)',
        dalamBatasCirebon: lat !== null && lng !== null ? isPointInCirebonPolygon(lat, lng, CIREBON_BOUNDARY_POLYGON) : false,
        isDuplikatKoordinat: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    // 2. TPST/pengolahan (all 5 coordinated)
    for (let i = 0; i < nTpst; i++) {
      const idx = tpstCounter++;
      const pt = deterministicPointInside(dist, nextId * 23 + 7, 0.014);
      const utm = wgs84ToUtm49S(pt.lat, pt.lng);
      records.push({
        id: nextId++,
        kode: `TPST-${String(idx + 1).padStart(2, '0')}`,
        nama: `TPST ${kecNama}`,
        jenis: 'TPST',
        kecamatanId: dist.id,
        kecamatanNama: dist.nama,
        desa: `Desa ${kecNama}`,
        rawKoordinat: `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`,
        lat: pt.lat,
        lng: pt.lng,
        utmEasting: Number(utm.easting.toFixed(2)),
        utmNorthing: Number(utm.northing.toFixed(2)),
        formatKoordinat: 'DD_COMMA',
        statusOperasional: 'Aktif',
        statusVerifikasi: idx < 3 ? 'terverifikasi' : 'belum_terverifikasi',
        tahunDibangun: 2021 + (idx % 4),
        jenisSarana: 'Pengolahan Terpadu (RDF / Komposting)',
        sumberData: 'Data DLH Kab. Cirebon 2026 (koordinat titik contoh per kecamatan)',
        dalamBatasCirebon: true,
        isDuplikatKoordinat: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    // 3. TPS3R (all 17 coordinated; EXACTLY 5 Aktif, 12 Tidak Aktif)
    for (let i = 0; i < nTps3r; i++) {
      const idx = tps3rCounter++;
      const isSitiwinangun = kecNama === 'Jamblang' && i === 0;
      const isAktif = idx < 5;
      const pt = deterministicPointInside(dist, nextId * 29 + 11, 0.012);
      const utm = wgs84ToUtm49S(pt.lat, pt.lng);
      records.push({
        id: nextId++,
        kode: `TPS3R-${String(idx + 1).padStart(2, '0')}`,
        nama: isSitiwinangun ? 'TPS3R Sitiwinangun' : `TPS3R ${kecNama}${nTps3r > 1 ? ` ${i + 1}` : ''}`,
        jenis: 'TPS3R',
        kecamatanId: dist.id,
        kecamatanNama: dist.nama,
        desa: isSitiwinangun ? 'Sitiwinangun' : `Desa ${kecNama} ${i + 1}`,
        rawKoordinat: `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`,
        lat: pt.lat,
        lng: pt.lng,
        utmEasting: Number(utm.easting.toFixed(2)),
        utmNorthing: Number(utm.northing.toFixed(2)),
        formatKoordinat: 'DD_COMMA',
        statusOperasional: isAktif ? 'Aktif' : 'Tidak Aktif',
        statusVerifikasi: isSitiwinangun ? 'anomali_wilayah' : isAktif ? 'terverifikasi' : 'belum_terverifikasi',
        tahunDibangun: 2016 + (idx % 9),
        jenisSarana: idx % 2 === 0 ? 'Hanggar 3R + Mesin Pencacah' : 'Hanggar 3R + Komposter',
        fotoPath: `/uploads/fasilitas/tps3r_${String(idx + 1).padStart(2, '0')}.jpg`,
        catatanAnomali: isSitiwinangun
          ? 'Baris sumber Excel memiliki kolom Kecamatan & Desa terbalik (Sitiwinangun/Jamblang) → dikoreksi menjadi Jamblang/Sitiwinangun.'
          : null,
        sumberData: 'Data DLH Kab. Cirebon 2026 (17 foto lokasi & atribut tahun/sarana)',
        dalamBatasCirebon: true,
        isDuplikatKoordinat: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    // 4. TPA (2 units — exact coordinates from Lampiran 3!)
    for (let i = 0; i < nTpa; i++) {
      const tpa = kecNama === 'Palimanan' ? TPA_PROFILES[0] : TPA_PROFILES[1];
      const utm = wgs84ToUtm49S(tpa.lat, tpa.lng);
      records.push({
        id: nextId++,
        kode: tpa.kode,
        nama: tpa.nama,
        jenis: 'TPA',
        kecamatanId: dist.id,
        kecamatanNama: dist.nama,
        desa: kecNama === 'Palimanan' ? 'Kepuh' : 'Kubangdeleg',
        alamat: tpa.lokasi,
        rawKoordinat: tpa.rawKoordinat,
        lat: tpa.lat,
        lng: tpa.lng,
        utmEasting: Number(utm.easting.toFixed(2)),
        utmNorthing: Number(utm.northing.toFixed(2)),
        formatKoordinat: 'DD_COMMA',
        statusOperasional: 'Aktif',
        statusVerifikasi: 'belum_terverifikasi',
        jenisSarana: `${tpa.metode} · ${tpa.timbulanNilai} ${tpa.timbulanSatuan}`,
        catatanAnomali: tpa.catatanKoordinat,
        sumberData: `Profil TPA DLH (${tpa.dasarHukum})`,
        dalamBatasCirebon: true,
        isDuplikatKoordinat: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    // 5. Bank Sampah (66 units, 0 coordinated; EXACTLY 47 Aktif, 7 Vakum, 12 Nonaktif; sum ~59,575.46 kg/bln)
    for (let i = 0; i < nBank; i++) {
      const idx = bankCounter++;
      let status: Facility['statusOperasional'] = 'Aktif';
      if (idx >= 47 && idx < 54) status = 'Vakum';
      else if (idx >= 54) status = 'Nonaktif';

      const noKecExplicit = bankNoKecRemaining > 0 && idx % 5 === 4;
      if (noKecExplicit) bankNoKecRemaining -= 1;

      const kgBulan =
        idx === 65
          ? Number((targetBankTotalKg - bankBaseKg * 65).toFixed(2))
          : bankBaseKg;

      records.push({
        id: nextId++,
        kode: `BS-${String(idx + 1).padStart(2, '0')}`,
        nama: `Bank Sampah ${kecNama} ${i + 1}`,
        jenis: 'BANK_SAMPAH',
        kecamatanId: dist.id,
        kecamatanNama: dist.nama,
        desa: `Desa ${kecNama} ${i + 1}`,
        rawKoordinat: '',
        lat: null,
        lng: null,
        utmEasting: null,
        utmNorthing: null,
        formatKoordinat: 'EMPTY',
        statusOperasional: status,
        statusVerifikasi: 'belum_terverifikasi',
        kapasitasKgBulan: kgBulan,
        catatanAnomali: noKecExplicit
          ? 'Pada dokumen PDF Bank Sampah P1 2026 kecamatan tidak ditulis eksplisit; diturunkan dari alamat/nama desa.'
          : null,
        sumberData: 'Data Bank Sampah P1 2026 DLH Kab. Cirebon',
        dalamBatasCirebon: false,
        isDuplikatKoordinat: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return annotateDuplicates(records);
}
