import { parseCoordinateString } from './coordinateParser';
import type {
  District,
  Facility,
  FacilityType,
  ImportPreviewRow,
  OperationalStatus,
} from '../types';

/**
 * Known village-to-district anomalies documented during PKL at DLH Kabupaten Cirebon.
 */
const KNOWN_DESA_TO_KECAMATAN: Record<string, string> = {
  sitiwinangun: 'Jamblang',
  karangreja: 'Suranenggala',
};

function normalizeJenis(raw: string): FacilityType | 'UNKNOWN' {
  const u = raw.trim().toUpperCase().replace(/[\s_-]+/g, '');
  if (u === 'TPS') return 'TPS';
  if (u.startsWith('TPST')) return 'TPST';
  if (u === 'TPS3R' || u === '3R') return 'TPS3R';
  if (u === 'TPA') return 'TPA';
  if (u.includes('BANK')) return 'BANK_SAMPAH';
  return 'UNKNOWN';
}

function normalizeStatus(raw: string, jenis: FacilityType | 'UNKNOWN'): OperationalStatus {
  const u = raw.trim().toLowerCase();
  if (u.includes('tidak aktif') || u.includes('nonaktif') || u.includes('non aktif')) {
    return jenis === 'BANK_SAMPAH' ? 'Nonaktif' : 'Tidak Aktif';
  }
  if (u.includes('vakum')) return 'Vakum';
  if (u.includes('aktif')) return 'Aktif';
  return jenis === 'TPS3R' || jenis === 'BANK_SAMPAH' ? 'Aktif' : 'Belum Diketahui';
}

/**
 * Split a CSV/TSV line respecting quoted fields.
 */
function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parse raw CSV or TSV text into preview rows with automatic coordinate normalization,
 * duplicate detection, and Kab. Cirebon region anomaly flagging.
 */
export function parseFacilityImportText(
  text: string,
  districts: District[],
  existingFacilities: Facility[]
): ImportPreviewRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
  const headerCells = splitDelimitedLine(firstLine, delimiter).map((h) => h.toLowerCase());
  const hasHeader =
    headerCells.some((h) => h.includes('nama') || h.includes('jenis') || h.includes('kecamatan') || h.includes('koordinat'));

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const districtMap = new Map(districts.map((d) => [d.nama.toLowerCase(), d.nama]));

  const existingCoordKeys = new Set<string>();
  const existingNameKeys = new Set<string>();
  for (const f of existingFacilities) {
    existingNameKeys.add(`${f.jenis}:${f.nama.trim().toLowerCase()}`);
    if (f.lat !== null && f.lng !== null) {
      existingCoordKeys.add(`${f.lat.toFixed(6)},${f.lng.toFixed(6)}`);
    }
  }
  const seenBatchCoords = new Set<string>();

  return dataLines.map((line, idx) => {
    const cols = splitDelimitedLine(line, delimiter);
    // Expected columns: nama | jenis | kecamatan | desa | koordinat | status
    const nama = cols[0] ?? '';
    const jenisRaw = cols[1] ?? 'TPS';
    const kecInput = cols[2] ?? '';
    const desaInput = cols[3] ?? '';
    const rawKoordinat = cols[4] ?? '';
    const statusRaw = cols[5] ?? '';

    const jenis = normalizeJenis(jenisRaw);
    const statusOperasional = normalizeStatus(statusRaw, jenis);
    const parsedCoord = parseCoordinateString(rawKoordinat);
    const warnings: string[] = [...parsedCoord.warnings, ...parsedCoord.errors];

    let kecResolved = districtMap.get(kecInput.trim().toLowerCase()) ?? kecInput.trim();
    let desaResolved = desaInput.trim();
    let isAnomalySwapped = false;
    let isAnomalyWrongDistrict = false;

    // Anomaly 1: Swapped Kecamatan & Desa (e.g. Sitiwinangun / Jamblang)
    if (districtMap.has(desaInput.trim().toLowerCase()) && !districtMap.has(kecInput.trim().toLowerCase())) {
      isAnomalySwapped = true;
      kecResolved = districtMap.get(desaInput.trim().toLowerCase())!;
      desaResolved = kecInput.trim();
      warnings.push(
        `Kolom Kecamatan & Desa terbalik (${kecInput}/${desaInput}) → disarankan ${kecResolved}/${desaResolved}.`
      );
    }

    // Anomaly 2: Known wrong kecamatan (e.g. Desa Karangreja tercatat di Kaliwedi padahal Suranenggala)
    const expectedKec = KNOWN_DESA_TO_KECAMATAN[desaResolved.toLowerCase()];
    if (expectedKec && kecResolved.toLowerCase() !== expectedKec.toLowerCase()) {
      isAnomalyWrongDistrict = true;
      warnings.push(
        `Anomali wilayah: Desa ${desaResolved} tercatat di ${kecResolved}, seharusnya ${expectedKec}.`
      );
      kecResolved = expectedKec;
    }

    // Check unknown district
    if (kecResolved && !districtMap.has(kecResolved.toLowerCase())) {
      warnings.push(`Kecamatan "${kecResolved}" belum cocok dengan 40 kecamatan resmi Kab. Cirebon.`);
    }

    // Duplicate check (coordinate or same name+type)
    let isDuplicate = false;
    if (parsedCoord.lat !== null && parsedCoord.lng !== null) {
      const cKey = `${parsedCoord.lat.toFixed(6)},${parsedCoord.lng.toFixed(6)}`;
      if (existingCoordKeys.has(cKey) || seenBatchCoords.has(cKey)) {
        isDuplicate = true;
        warnings.push('Koordinat duplikat dengan data yang sudah ada (dihitung 1× pada NNA/KDE).');
      }
      seenBatchCoords.add(cKey);
    }
    if (existingNameKeys.has(`${jenis}:${nama.trim().toLowerCase()}`)) {
      isDuplicate = true;
      warnings.push('Nama dan jenis fasilitas sudah tercatat di basis data.');
    }

    const isValid =
      nama.trim().length > 0 &&
      jenis !== 'UNKNOWN' &&
      parsedCoord.errors.length === 0;

    if (jenis === 'UNKNOWN') {
      warnings.push(`Jenis fasilitas "${jenisRaw}" tidak dikenali.`);
    }

    return {
      rowNumber: idx + (hasHeader ? 2 : 1),
      nama: nama.trim(),
      jenis,
      kecamatanInput: kecInput.trim(),
      kecamatanResolved: kecResolved,
      desaInput: desaInput.trim(),
      desaResolved,
      rawKoordinat: rawKoordinat.trim(),
      lat: parsedCoord.lat,
      lng: parsedCoord.lng,
      formatKoordinat: parsedCoord.format,
      statusOperasional,
      warnings,
      isValid,
      isDuplicate,
      isAnomalySwapped,
      isAnomalyWrongDistrict,
    };
  });
}

export const SAMPLE_IMPORT_CSV = `nama,jenis,kecamatan,desa,koordinat,status
TPS3R Sitiwinangun (Uji Tukar),TPS3R,Sitiwinangun,Jamblang,"-6.701850, 108.458120",Aktif
TPS Desa Karangreja (Uji Wilayah),TPS,Kaliwedi,Karangreja,"-6.647200 108.534900",Aktif
TPS Contoh Format DMS,TPS,Waled,Waled Kota,"06°52'44,48"" S 108°39'33,91"" E",Aktif
TPS Duplikat Gunung Santri,TPS,Palimanan,Kepuh,"-6.741038, 108.411562",Aktif
Bank Sampah Sejahtera Baru,BANK_SAMPAH,Sumber,Kemantren,,Aktif`;
