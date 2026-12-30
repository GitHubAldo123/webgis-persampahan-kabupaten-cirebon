import type { CoordinateFormat } from '../types';

export interface ParsedCoordinate {
  lat: number | null;
  lng: number | null;
  format: CoordinateFormat;
  utmEasting: number | null;
  utmNorthing: number | null;
  inCirebonBbox: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Bounding box encompassing Kabupaten Cirebon (with modest safety margin for border villages).
 * South/North: -6.99 to -6.50 | West/East: 108.30 to 108.88
 */
export const CIREBON_BBOX = {
  minLat: -7.02,
  maxLat: -6.48,
  minLng: 108.28,
  maxLng: 108.92,
} as const;

/**
 * WGS 84 ellipsoid constants for Transverse Mercator projection (UTM Zone 49S, EPSG:32749).
 */
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const UTM_ZONE_49_LON0 = ((49 - 1) * 6 - 180 + 3) * (Math.PI / 180); // 111° E
const FALSE_EASTING = 500000.0;
const FALSE_NORTHING_SOUTH = 10000000.0;

/**
 * Convert WGS 84 geographic coordinates (EPSG:4326) to UTM Zone 49S (EPSG:32749) meters.
 * Accurate to sub-millimeter within the UTM zone (matches PostGIS ST_Transform(geom, 32749)).
 */
export function wgs84ToUtm49S(latDeg: number, lngDeg: number): { easting: number; northing: number } {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lngDeg * Math.PI) / 180;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = WGS84_EP2 * cosLat * cosLat;
  const A = cosLat * (lon - UTM_ZONE_49_LON0);

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;

  const M =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * WGS84_E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat));

  const easting =
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * Math.pow(A, 5)) / 120) +
    FALSE_EASTING;

  let northing =
    UTM_K0 *
    (M +
      N *
        tanLat *
        (Math.pow(A, 2) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * Math.pow(A, 6)) / 720));

  if (latDeg < 0) {
    northing += FALSE_NORTHING_SOUTH;
  }

  return { easting, northing };
}

/**
 * Inverse projection: UTM Zone 49S (EPSG:32749) meters to WGS 84 geographic degrees (EPSG:4326).
 */
export function utm49SToWgs84(easting: number, northing: number): { lat: number; lng: number } {
  const x = easting - FALSE_EASTING;
  const y = northing - FALSE_NORTHING_SOUTH;

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;
  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));

  const M = y / UTM_K0;
  const mu = M / (WGS84_A * (1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));

  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);

  const N1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sin1 * sin1);
  const T1 = tan1 * tan1;
  const C1 = WGS84_EP2 * cos1 * cos1;
  const R1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sin1 * sin1, 1.5);
  const D = x / (N1 * UTM_K0);

  const latRad =
    phi1 -
    ((N1 * tan1) / R1) *
      (Math.pow(D, 2) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * WGS84_EP2) * Math.pow(D, 4)) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * WGS84_EP2 - 3 * C1 * C1) * Math.pow(D, 6)) /
          720);

  const lonRad =
    UTM_ZONE_49_LON0 +
    (D -
      ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * WGS84_EP2 + 24 * T1 * T1) * Math.pow(D, 5)) /
        120) /
      cos1;

  return {
    lat: (latRad * 180) / Math.PI,
    lng: (lonRad * 180) / Math.PI,
  };
}

export function isWithinCirebonBbox(lat: number, lng: number): boolean {
  return (
    lat >= CIREBON_BBOX.minLat &&
    lat <= CIREBON_BBOX.maxLat &&
    lng >= CIREBON_BBOX.minLng &&
    lng <= CIREBON_BBOX.maxLng
  );
}

function dmsComponentToDecimal(deg: string, min: string, sec: string, hemi: string): number {
  const d = parseFloat(deg.replace(',', '.'));
  const m = parseFloat(min.replace(',', '.'));
  const s = parseFloat(sec.replace(',', '.'));
  let decimal = d + m / 60 + s / 3600;
  const upper = hemi.toUpperCase();
  if (upper === 'S' || upper === 'LS' || upper === 'W' || upper === 'BB') {
    decimal = -Math.abs(decimal);
  }
  return decimal;
}

/**
 * Normalize messy DLH coordinate strings into WGS 84 decimal degrees and UTM 49S meters.
 * Handles:
 *  - DD comma: "-6.741038, 108.411562"
 *  - DD space (no comma): "-6.866485 108.614332"
 *  - DD semicolon with Indonesian decimal comma: "-6,741038; 108,411562"
 *  - DMS (with comma or dot seconds, Indonesian/English hemisphere): `06°52'44,48" S 108°39'33,91" E`
 */
export function parseCoordinateString(rawInput: string | null | undefined): ParsedCoordinate {
  const raw = (rawInput ?? '').trim();
  if (!raw || raw === '-' || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'n/a') {
    return {
      lat: null,
      lng: null,
      format: 'EMPTY',
      utmEasting: null,
      utmNorthing: null,
      inCirebonBbox: false,
      errors: [],
      warnings: ['Koordinat belum tersedia.'],
    };
  }

  // Replace typographic primes/quotes
  const cleaned = raw
    .replace(/[º˚]/g, '°')
    .replace(/[′’‘]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. Check DMS format: 06°52'44,48" S 108°39'33,91" E  (also supports LS/LU/BT/BB)
  const dmsRegex =
    /(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:[.,]\d+)?)\s*"?\s*([NSEW]|LS|LU|BT|BB)[\s,;/]+(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:[.,]\d+)?)\s*"?\s*([NSEW]|LS|LU|BT|BB)/i;
  const dmsMatch = cleaned.match(dmsRegex);
  if (dmsMatch) {
    const val1 = dmsComponentToDecimal(dmsMatch[1], dmsMatch[2], dmsMatch[3], dmsMatch[4]);
    const val2 = dmsComponentToDecimal(dmsMatch[5], dmsMatch[6], dmsMatch[7], dmsMatch[8]);
    const hemi1 = dmsMatch[4].toUpperCase();
    const isFirstLng = hemi1 === 'E' || hemi1 === 'W' || hemi1 === 'BT' || hemi1 === 'BB';
    const lat = isFirstLng ? val2 : val1;
    const lng = isFirstLng ? val1 : val2;
    return finalizeParsed(lat, lng, 'DMS');
  }

  // 2. Check semicolon-separated decimal (common in Indonesian Excel: -6,741038; 108,411562)
  if (cleaned.includes(';')) {
    const parts = cleaned.split(';').map((p) => p.trim().replace(',', '.'));
    if (parts.length === 2 && isNumeric(parts[0]) && isNumeric(parts[1])) {
      return finalizeParsed(parseFloat(parts[0]), parseFloat(parts[1]), 'DD_SEMICOLON');
    }
  }

  // 3. Check comma-separated DD: -6.741038, 108.411562
  const ddCommaMatch = cleaned.match(/^([+-]?\d{1,3}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
  if (ddCommaMatch) {
    return finalizeParsed(parseFloat(ddCommaMatch[1]), parseFloat(ddCommaMatch[2]), 'DD_COMMA');
  }

  // 4. Check space-separated DD (anomaly found in DLH Excel: -6.866485 108.614332)
  const ddSpaceMatch = cleaned.match(/^([+-]?\d{1,3}(?:[.,]\d+)?)\s+([+-]?\d{1,3}(?:[.,]\d+)?)$/);
  if (ddSpaceMatch) {
    const lat = parseFloat(ddSpaceMatch[1].replace(',', '.'));
    const lng = parseFloat(ddSpaceMatch[2].replace(',', '.'));
    return finalizeParsed(lat, lng, 'DD_SPACE', [
      'Format koordinat dipisahkan spasi tanpa koma; otomatis dinormalisasi ke DD WGS 84.',
    ]);
  }

  return {
    lat: null,
    lng: null,
    format: 'INVALID',
    utmEasting: null,
    utmNorthing: null,
    inCirebonBbox: false,
    errors: [`Format koordinat "${raw}" tidak dikenali. Gunakan DD (-6.741, 108.411), spasi (-6.866 108.614), atau DMS (06°52'44,48" S 108°39'33,91" E).`],
    warnings: [],
  };
}

function isNumeric(val: string): boolean {
  return /^[+-]?\d+(?:\.\d+)?$/.test(val);
}

function finalizeParsed(
  rawLat: number,
  rawLng: number,
  format: CoordinateFormat,
  initialWarnings: string[] = []
): ParsedCoordinate {
  const warnings = [...initialWarnings];
  const errors: string[] = [];
  let lat = rawLat;
  let lng = rawLng;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      lat: null,
      lng: null,
      format: 'INVALID',
      utmEasting: null,
      utmNorthing: null,
      inCirebonBbox: false,
      errors: ['Nilai lintang atau bujur tidak valid.'],
      warnings,
    };
  }

  // Detect swapped lat/lng (e.g., 108.41, -6.74)
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    const temp = lat;
    lat = lng;
    lng = temp;
    warnings.push('Urutan lintang & bujur terdeteksi terbalik; otomatis ditukar.');
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    errors.push(`Koordinat berada di luar rentang global WGS 84 (${lat}, ${lng}).`);
    return {
      lat: null,
      lng: null,
      format: 'INVALID',
      utmEasting: null,
      utmNorthing: null,
      inCirebonBbox: false,
      errors,
      warnings,
    };
  }

  const inBbox = isWithinCirebonBbox(lat, lng);
  if (!inBbox) {
    warnings.push('Titik berada di luar bounding box Kabupaten Cirebon (perlu verifikasi lokasi).');
  }

  const { easting, northing } = wgs84ToUtm49S(lat, lng);

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    format,
    utmEasting: Number(easting.toFixed(2)),
    utmNorthing: Number(northing.toFixed(2)),
    inCirebonBbox: inBbox,
    errors,
    warnings,
  };
}

export function formatCoordPair(lat: number | null, lng: number | null): string {
  if (lat === null || lng === null) return '—';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function formatCoordLabel(format: CoordinateFormat): string {
  switch (format) {
    case 'DD_COMMA':
      return 'DD (koma)';
    case 'DD_SPACE':
      return 'DD (spasi tanpa koma)';
    case 'DD_SEMICOLON':
      return 'DD (titik koma ID)';
    case 'DMS':
      return 'DMS';
    case 'EMPTY':
      return 'Belum berkoordinat';
    case 'INVALID':
      return 'Tidak valid';
  }
}
