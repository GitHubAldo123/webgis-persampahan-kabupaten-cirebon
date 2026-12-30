export type FacilityType = 'TPS' | 'TPST' | 'TPS3R' | 'TPA' | 'BANK_SAMPAH';

export type OperationalStatus = 'Aktif' | 'Tidak Aktif' | 'Vakum' | 'Nonaktif' | 'Belum Diketahui';

export type VerificationStatus = 'terverifikasi' | 'belum_terverifikasi' | 'anomali_wilayah';

export type CoordinateFormat = 'DD_COMMA' | 'DD_SPACE' | 'DD_SEMICOLON' | 'DMS' | 'INVALID' | 'EMPTY';

export interface Facility {
  id: number;
  kode: string;
  nama: string;
  jenis: FacilityType;
  kecamatanId: number | null;
  kecamatanNama: string;
  desa: string;
  alamat?: string;
  rawKoordinat: string;
  lat: number | null;
  lng: number | null;
  utmEasting: number | null;
  utmNorthing: number | null;
  formatKoordinat: CoordinateFormat;
  statusOperasional: OperationalStatus;
  statusVerifikasi: VerificationStatus;
  tahunDibangun?: number | null;
  jenisSarana?: string | null;
  kapasitasKgBulan?: number | null;
  fotoPath?: string | null;
  catatanAnomali?: string | null;
  sumberData: string;
  dalamBatasCirebon: boolean;
  isDuplikatKoordinat: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface District {
  id: number;
  kode: string;
  nama: string;
  lat: number;
  lng: number;
  luasKm2: number;
  penduduk2025: number;
  wilayahTpa: 'Barat' | 'Timur' | 'Keduanya' | 'Belum Tercatat';
}

export interface TpaBoundaryVertex {
  urutan: number;
  dms: string;
  lat: number;
  lng: number;
}

export interface TpaProfile {
  id: number;
  kode: string;
  nama: string;
  lokasi: string;
  kecamatanId: number;
  kecamatanNama: string;
  riwayatOperasional: string;
  luasHa: number;
  luasEfektifHa?: number;
  luasTerisiHa?: number;
  timbulanNilai: number;
  timbulanSatuan: 'm³/hari' | 'ton/hari';
  metode: string;
  alatBerat: string;
  pengolahanLindi: string;
  fasilitasDalamArea: string;
  dasarHukum: string;
  lat: number;
  lng: number;
  rawKoordinat: string;
  catatanKoordinat: string;
  statusVerifikasi: VerificationStatus;
  kecamatanLayananIds: number[];
  kecamatanLayananNama: string[];
  batasVertices: TpaBoundaryVertex[];
}

export type NnaPattern =
  | 'Mengelompok'
  | 'Menyebar'
  | 'Belum cukup bukti berbeda dari acak';

export interface NnaResult {
  nTotalKandidat: number;
  nValidAnalisis: number;
  nDikecualikanDuplikat: number;
  nDikecualikanLuarBatas: number;
  nDikecualikanTanpaKoordinat: number;
  nBelumTerverifikasiDiikutsertakan: number;
  areaM2: number;
  areaKm2: number;
  sumNearestDistM: number;
  dObsM: number;
  dExpM: number;
  rnIndex: number;
  standardErrorM: number;
  zScore: number;
  pValue: number;
  pola: NnaPattern;
  sridAnalisis: 32749;
  nearestNeighbors: Array<{
    facilityId: number;
    kode: string;
    nama: string;
    nearestId: number;
    nearestNama: string;
    distanceM: number;
  }>;
  computedAt: string;
}

export interface KdeGridMeta {
  radiusM: number;
  cellSizeM: number;
  cols: number;
  rows: number;
  minEasting: number;
  maxEasting: number;
  minNorthing: number;
  maxNorthing: number;
  boundsLatLng: [[number, number], [number, number]];
  unit: 'titik/km²';
  kernel: 'Quartic (Biweight)';
  nPoints: number;
  maxDensity: number;
  meanPositiveDensity: number;
  breaks: [number, number, number]; // [lowUpper, medUpper, max]
  classCounts: {
    rendah: number;
    sedang: number;
    tinggi: number;
  };
  hotspotZones: Array<{
    rank: number;
    lat: number;
    lng: number;
    kecamatanTerdekat: string;
    densityTitikKm2: number;
  }>;
}

export interface KdeResult {
  scenarioId: 'S1' | 'S2' | 'S3' | 'CUSTOM';
  meta: KdeGridMeta;
  /** Compact base64 PNG data URL rendered server-side or client-side via canvas */
  values: number[];
  computedAt: string;
}

export interface SpatialAnalysisPayload {
  scenario: 'S1' | 'S2' | 'S3';
  radiusM: number;
  cellSizeM: number;
  includedTypes: FacilityType[];
  nna: NnaResult;
  kde: KdeResult;
}

export interface DistrictSummaryRow {
  districtId: number;
  nama: string;
  tps: number;
  tpst: number;
  tps3r: number;
  tpa: number;
  bankSampah: number;
  total: number;
  berkoordinat: number;
  belumBerkoordinat: number;
  tpaNames: string[];
  tpaCoverageStatus: 'Barat' | 'Timur' | 'Keduanya' | 'Belum Tercatat';
}

export interface ImportPreviewRow {
  rowNumber: number;
  nama: string;
  jenis: FacilityType | 'UNKNOWN';
  kecamatanInput: string;
  kecamatanResolved: string;
  desaInput: string;
  desaResolved: string;
  rawKoordinat: string;
  lat: number | null;
  lng: number | null;
  formatKoordinat: CoordinateFormat;
  statusOperasional: OperationalStatus;
  warnings: string[];
  isValid: boolean;
  isDuplicate: boolean;
  isAnomalySwapped: boolean;
  isAnomalyWrongDistrict: boolean;
}

export interface AuditLogEntry {
  id: number;
  timestamp: string;
  actor: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT' | 'FIX_ANOMALY' | 'ANALYSIS' | 'AUTH';
  target: string;
  detail: string;
}

export interface SummaryStats {
  totalCatatan: number;
  totalBerkoordinat: number;
  totalBelumBerkoordinat: number;
  utamaTotal: number;
  utamaBerkoordinat: number;
  utamaBelumBerkoordinat: number;
  byJenis: Record<FacilityType, { total: number; berkoordinat: number; belum: number }>;
  tps3rStatus: { aktif: number; tidakAktif: number };
  bankSampahStatus: { aktif: number; vakum: number; nonaktif: number; totalKgBulan: number; tanpaKecamatan: number };
  anomalyCount: number;
  duplikatKoordinatCount: number;
  tpaOverlapCount: number;
  tpaUnassignedCount: number;
}
