export interface BlueprintFile {
  id: string;
  path: string;
  title: string;
  language: 'sql' | 'php' | 'markdown';
  description: string;
  content: string;
}

export const BLUEPRINT_FILES: BlueprintFile[] = [
  {
    id: 'init-postgis',
    path: 'database/sql/01_init_postgis.sql',
    title: '01_init_postgis.sql — Skema PostgreSQL 18 + PostGIS 3.7',
    language: 'sql',
    description:
      'DDL lengkap untuk tabel wilayah, fasilitas (SRID 4326), relasi many-to-many layanan TPA, poligon batas Kab. Cirebon (dengan hole Kota Cirebon), hasil analisis NNA/KDE, dan log audit.',
    content: `-- ============================================================================
-- WebGIS Persampahan Kabupaten Cirebon — Inisialisasi PostgreSQL 18 + PostGIS 3.7
-- Database: webgis_persampahan_cirebon
-- SRID Penyimpanan: 4326 (WGS 84) | SRID Analisis: 32749 (UTM Zona 49S)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- 1. Batas Administrasi Kabupaten Cirebon (MultiPolygon; tanpa Kota Cirebon)
CREATE TABLE IF NOT EXISTS batas_kabupaten (
    id              SERIAL PRIMARY KEY,
    kode_bps        VARCHAR(10) UNIQUE NOT NULL DEFAULT '3209',
    nama            VARCHAR(100) NOT NULL DEFAULT 'Kabupaten Cirebon',
    luas_km2_bps    NUMERIC(10, 2) NOT NULL DEFAULT 1075.16,
    penduduk_2025   INTEGER NOT NULL DEFAULT 2413814,
    geom            geometry(MultiPolygon, 4326) NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_batas_kab_geom ON batas_kabupaten USING GIST (geom);

-- 2. Master 40 Kecamatan Kabupaten Cirebon
CREATE TABLE IF NOT EXISTS kecamatan (
    id              SERIAL PRIMARY KEY,
    kode_bps        VARCHAR(10) UNIQUE NOT NULL,
    nama            VARCHAR(100) UNIQUE NOT NULL,
    luas_km2        NUMERIC(8, 2),
    penduduk_2025   INTEGER,
    geom            geometry(MultiPolygon, 4326),
    centroid_geom   geometry(Point, 4326)
);
CREATE INDEX IF NOT EXISTS idx_kecamatan_geom ON kecamatan USING GIST (geom);

-- 3. Jenis Fasilitas (TPS, TPST, TPS3R, TPA, BANK_SAMPAH)
CREATE TABLE IF NOT EXISTS jenis_fasilitas (
    id                  SERIAL PRIMARY KEY,
    kode                VARCHAR(20) UNIQUE NOT NULL,
    nama                VARCHAR(80) NOT NULL,
    masuk_analisis_nna  BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT INTO jenis_fasilitas (kode, nama, masuk_analisis_nna) VALUES
    ('TPS', 'Tempat Penampungan Sementara', TRUE),
    ('TPST', 'Tempat Pengolahan Sampah Terpadu', TRUE),
    ('TPS3R', 'TPS Reduce Reuse Recycle', TRUE),
    ('TPA', 'Tempat Pemrosesan Akhir', FALSE),
    ('BANK_SAMPAH', 'Bank Sampah', FALSE)
ON CONFLICT (kode) DO NOTHING;

-- 4. Tabel Utama Fasilitas Persampahan
CREATE TABLE IF NOT EXISTS fasilitas (
    id                  SERIAL PRIMARY KEY,
    kode                VARCHAR(30) UNIQUE NOT NULL,
    nama                VARCHAR(160) NOT NULL,
    jenis_id            INTEGER NOT NULL REFERENCES jenis_fasilitas(id),
    kecamatan_id        INTEGER REFERENCES kecamatan(id),
    desa                VARCHAR(120),
    alamat              TEXT,
    raw_koordinat       VARCHAR(120),
    format_koordinat    VARCHAR(20) NOT NULL DEFAULT 'EMPTY',
    geom                geometry(Point, 4326),
    status_operasional  VARCHAR(30) NOT NULL DEFAULT 'Belum Diketahui',
    status_verifikasi   VARCHAR(30) NOT NULL DEFAULT 'belum_terverifikasi'
                        CHECK (status_verifikasi IN ('terverifikasi', 'belum_terverifikasi', 'anomali_wilayah')),
    tahun_dibangun      SMALLINT,
    jenis_sarana        VARCHAR(160),
    kapasitas_kg_bulan  NUMERIC(12, 2),
    foto_path           VARCHAR(255),
    catatan_anomali     TEXT,
    sumber_data         VARCHAR(200),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fasilitas_geom ON fasilitas USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_fasilitas_jenis ON fasilitas (jenis_id);
CREATE INDEX IF NOT EXISTS idx_fasilitas_kec ON fasilitas (kecamatan_id);

-- 5. Profil TPA & Relasi Many-to-Many Wilayah Layanan
--    Catatan penting: Kec. Mundu tercatat di KEDUA TPA; Kec. Tengah Tani BELUM tercatat.
CREATE TABLE IF NOT EXISTS tpa_profil (
    id                      SERIAL PRIMARY KEY,
    fasilitas_id            INTEGER UNIQUE NOT NULL REFERENCES fasilitas(id) ON DELETE CASCADE,
    riwayat_operasional     TEXT,
    luas_ha                 NUMERIC(6, 2) NOT NULL,
    luas_efektif_ha         NUMERIC(6, 2),
    luas_terisi_ha          NUMERIC(6, 2),
    timbulan_nilai          NUMERIC(10, 2) NOT NULL,
    timbulan_satuan         VARCHAR(20) NOT NULL CHECK (timbulan_satuan IN ('m³/hari', 'ton/hari')),
    metode                  VARCHAR(120),
    alat_berat              TEXT,
    pengolahan_lindi        TEXT,
    fasilitas_dalam_area    TEXT,
    dasar_hukum             VARCHAR(160),
    batas_geom              geometry(Polygon, 4326)
);

CREATE TABLE IF NOT EXISTS tpa_layanan_kecamatan (
    tpa_id          INTEGER NOT NULL REFERENCES tpa_profil(id) ON DELETE CASCADE,
    kecamatan_id    INTEGER NOT NULL REFERENCES kecamatan(id) ON DELETE CASCADE,
    catatan         TEXT,
    PRIMARY KEY (tpa_id, kecamatan_id)
);

-- 6. Riwayat Hasil Analisis NNA & KDE
CREATE TABLE IF NOT EXISTS hasil_analisis (
    id                  SERIAL PRIMARY KEY,
    skenario            VARCHAR(10) NOT NULL CHECK (skenario IN ('S1', 'S2', 'S3', 'CUSTOM')),
    n_valid             INTEGER NOT NULL,
    n_duplikat_dibuang  INTEGER NOT NULL DEFAULT 0,
    area_m2             DOUBLE PRECISION NOT NULL,
    d_obs_m             DOUBLE PRECISION NOT NULL,
    d_exp_m             DOUBLE PRECISION NOT NULL,
    rn_index            DOUBLE PRECISION NOT NULL,
    se_m                DOUBLE PRECISION NOT NULL,
    z_score             DOUBLE PRECISION NOT NULL,
    p_value             DOUBLE PRECISION NOT NULL,
    pola                VARCHAR(60) NOT NULL,
    kde_radius_m        INTEGER NOT NULL,
    kde_cell_size_m     INTEGER NOT NULL DEFAULT 100,
    kde_raster_path     VARCHAR(255),
    kde_breaks_json     JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Pengguna Admin & Audit Log
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    username        VARCHAR(60) UNIQUE NOT NULL,
    nama_lengkap    VARCHAR(120) NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20) NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'operator')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
    id              BIGSERIAL PRIMARY KEY,
    actor           VARCHAR(80) NOT NULL,
    action          VARCHAR(30) NOT NULL,
    target          VARCHAR(120) NOT NULL,
    detail          TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`,
  },
  {
    id: 'views-qgis',
    path: 'database/sql/02_views_qgis.sql',
    title: '02_views_qgis.sql — View Verifikasi QGIS 3.44.15 LTR',
    language: 'sql',
    description:
      'Query SQL siap pakai untuk koneksi langsung QGIS 3.44.15 LTR ke PostGIS lokal guna memverifikasi titik unik NNA/KDE (EPSG:32749), duplikat koordinat, cakupan layanan TPA, dan faktor konversi Heatmap QGIS Raw.',
    content: `-- ============================================================================
-- View Spasial & Query Verifikasi QGIS 3.44.15 LTR
-- Proyeksi Analisis: ST_Transform(geom, 32749) — UTM Zona 49S
-- ============================================================================

-- A. Titik valid unik untuk NNA & KDE (TPS, TPST, TPS3R; deduplikasi ST_SnapToGrid 0.1m)
CREATE OR REPLACE VIEW vw_titik_analisis_unik_32749 AS
WITH kandidat AS (
    SELECT DISTINCT ON (ROUND(ST_X(f.geom)::numeric, 6), ROUND(ST_Y(f.geom)::numeric, 6))
        f.id,
        f.kode,
        f.nama,
        j.kode AS jenis,
        k.nama AS kecamatan,
        f.desa,
        f.status_operasional,
        f.status_verifikasi,
        ST_Transform(f.geom, 32749) AS geom_32749
    FROM fasilitas f
    JOIN jenis_fasilitas j ON j.id = f.jenis_id
    LEFT JOIN kecamatan k ON k.id = f.kecamatan_id
    LEFT JOIN batas_kabupaten b ON ST_Covers(b.geom, f.geom)
    WHERE j.masuk_analisis_nna = TRUE
      AND f.geom IS NOT NULL
      AND (b.id IS NOT NULL OR b.id IS NULL) -- Aktifkan 'b.id IS NOT NULL' setelah poligon resmi dimuat
    ORDER BY
        ROUND(ST_X(f.geom)::numeric, 6),
        ROUND(ST_Y(f.geom)::numeric, 6),
        CASE f.status_verifikasi WHEN 'terverifikasi' THEN 0 ELSE 1 END,
        f.id ASC
)
SELECT * FROM kandidat;

-- B. Perhitungan Jarak Tetangga Terdekat (d_obs) langsung di PostGIS EPSG:32749
CREATE OR REPLACE VIEW vw_nna_summary_32749 AS
WITH nn AS (
    SELECT
        a.id,
        (
            SELECT ST_Distance(a.geom_32749, b.geom_32749)
            FROM vw_titik_analisis_unik_32749 b
            WHERE b.id <> a.id
            ORDER BY a.geom_32749 <-> b.geom_32749
            LIMIT 1
        ) AS d_i
    FROM vw_titik_analisis_unik_32749 a
),
stats AS (
    SELECT
        COUNT(*)::double precision AS n,
        AVG(d_i) AS d_obs_m,
        1075160000.0::double precision AS area_m2 -- atau ST_Area(ST_Transform(geom, 32749))
    FROM nn
)
SELECT
    n::integer AS n_valid,
    ROUND(d_obs_m::numeric, 2) AS d_obs_m,
    ROUND((0.5 / SQRT(n / area_m2))::numeric, 2) AS d_exp_m,
    ROUND((d_obs_m / (0.5 / SQRT(n / area_m2)))::numeric, 4) AS rn_index,
    ROUND(((0.26136 * SQRT(area_m2)) / n)::numeric, 2) AS se_m,
    ROUND(((d_obs_m - (0.5 / SQRT(n / area_m2))) / ((0.26136 * SQRT(area_m2)) / n))::numeric, 4) AS z_score
FROM stats;

-- C. Deteksi Kecamatan Overlap (Mundu) & Belum Tercatat (Tengah Tani) pada TPA
CREATE OR REPLACE VIEW vw_tpa_coverage_audit AS
SELECT
    k.id,
    k.nama AS kecamatan,
    COUNT(tlk.tpa_id) AS jumlah_tpa,
    COALESCE(STRING_AGG(f.nama, ', ' ORDER BY f.nama), 'Belum Tercatat') AS daftar_tpa,
    CASE
        WHEN COUNT(tlk.tpa_id) = 0 THEN 'Belum Tercatat'
        WHEN COUNT(tlk.tpa_id) > 1 THEN 'Overlap (2 TPA)'
        ELSE 'Normal (1 TPA)'
    END AS status_cakupan
FROM kecamatan k
LEFT JOIN tpa_layanan_kecamatan tlk ON tlk.kecamatan_id = k.id
LEFT JOIN tpa_profil tp ON tp.id = tlk.tpa_id
LEFT JOIN fasilitas f ON f.id = tp.fasilitas_id
GROUP BY k.id, k.nama
ORDER BY jumlah_tpa DESC, k.nama ASC;

-- Catatan Verifikasi KDE QGIS 3.44.15 LTR:
--   1. Buka Processing Toolbox -> Interpolation -> Heatmap (Kernel Density Estimation)
--   2. Layer: vw_titik_analisis_unik_32749 (EPSG:32749)
--   3. Radius: 2000 / 3000 / 5000 meter | Pixel size: 100 meter | Kernel: Quartic
--   4. Output value scaling: Raw
--   5. Kalikan raster output di Raster Calculator dengan:
--        ("heatmap_raw@1" * 3.0) / (3.14159265359 * (r_km ^ 2))
--      sehingga satuan identik dengan WebGIS (titik/km²).
`,
  },
  {
    id: 'ci4-coord-parser',
    path: 'app/Libraries/CoordinateParser.php',
    title: 'CoordinateParser.php — Parser DD/DMS (PHP 8.5 / CI4)',
    language: 'php',
    description:
      'Library PHP 8.5 bebas deprecated warning untuk normalisasi koordinat DD (koma/spasi/titik koma) dan DMS ke WGS 84 (EPSG:4326) serta validasi bounding box Kabupaten Cirebon.',
    content: `<?php

declare(strict_types=1);

namespace App\\Libraries;

final class CoordinateParser
{
    public const MIN_LAT = -7.02;
    public const MAX_LAT = -6.48;
    public const MIN_LNG = 108.28;
    public const MAX_LNG = 108.92;

    /**
     * @return array{lat: ?float, lng: ?float, format: string, in_bbox: bool, error: ?string}
     */
    public function parse(?string $raw): array
    {
        $clean = trim((string) $raw);
        if ($clean === '' || $clean === '-' || strtolower($clean) === 'null') {
            return ['lat' => null, 'lng' => null, 'format' => 'EMPTY', 'in_bbox' => false, 'error' => null];
        }

        $clean = str_replace(['º', '˚'], '°', $clean);
        $clean = str_replace(['′', '’', '‘'], "'", $clean);
        $clean = str_replace(['″', '“', '”'], '"', $clean);
        $clean = preg_replace('/\\s+/', ' ', $clean) ?? $clean;

        // 1. Format DMS (contoh: 06°52'44,48" S 108°39'33,91" E)
        $dmsPattern = '/(\\d{1,3})\\s*°\\s*(\\d{1,2})\\s*\\'\\s*(\\d{1,2}(?:[.,]\\d+)?)\\s*"?\\s*([NSEW]|LS|LU|BT|BB)[\\s,;\\/]+(\\d{1,3})\\s*°\\s*(\\d{1,2})\\s*\\'\\s*(\\d{1,2}(?:[.,]\\d+)?)\\s*"?\\s*([NSEW]|LS|LU|BT|BB)/i';
        if (preg_match($dmsPattern, $clean, $m) === 1) {
            $v1 = $this->dmsToDecimal($m[1], $m[2], $m[3], $m[4]);
            $v2 = $this->dmsToDecimal($m[5], $m[6], $m[7], $m[8]);
            $firstIsLng = in_array(strtoupper($m[4]), ['E', 'W', 'BT', 'BB'], true);
            $lat = $firstIsLng ? $v2 : $v1;
            $lng = $firstIsLng ? $v1 : $v2;
            return $this->finalize($lat, $lng, 'DMS');
        }

        // 2. Titik koma Indonesia (-6,741038; 108,411562)
        if (str_contains($clean, ';')) {
            $parts = array_map(static fn (string $p): string => str_replace(',', '.', trim($p)), explode(';', $clean));
            if (count($parts) === 2 && is_numeric($parts[0]) && is_numeric($parts[1])) {
                return $this->finalize((float) $parts[0], (float) $parts[1], 'DD_SEMICOLON');
            }
        }

        // 3. DD dengan koma (-6.741038, 108.411562)
        if (preg_match('/^([+-]?\\d{1,3}(?:\\.\\d+)?)\\s*,\\s*([+-]?\\d{1,3}(?:\\.\\d+)?)$/', $clean, $m) === 1) {
            return $this->finalize((float) $m[1], (float) $m[2], 'DD_COMMA');
        }

        // 4. DD spasi tanpa koma (-6.866485 108.614332)
        if (preg_match('/^([+-]?\\d{1,3}(?:[.,]\\d+)?)\\s+([+-]?\\d{1,3}(?:[.,]\\d+)?)$/', $clean, $m) === 1) {
            $lat = (float) str_replace(',', '.', $m[1]);
            $lng = (float) str_replace(',', '.', $m[2]);
            return $this->finalize($lat, $lng, 'DD_SPACE');
        }

        return [
            'lat' => null,
            'lng' => null,
            'format' => 'INVALID',
            'in_bbox' => false,
            'error' => "Format koordinat '{$clean}' tidak dikenali.",
        ];
    }

    private function dmsToDecimal(string $deg, string $min, string $sec, string $hemi): float
    {
        $val = (float) str_replace(',', '.', $deg)
            + ((float) str_replace(',', '.', $min) / 60.0)
            + ((float) str_replace(',', '.', $sec) / 3600.0);

        return in_array(strtoupper($hemi), ['S', 'LS', 'W', 'BB'], true) ? -abs($val) : abs($val);
    }

    /**
     * @return array{lat: ?float, lng: ?float, format: string, in_bbox: bool, error: ?string}
     */
    private function finalize(float $lat, float $lng, string $format): array
    {
        if (abs($lat) > 90.0 && abs($lng) <= 90.0) {
            [$lat, $lng] = [$lng, $lat];
        }

        $inBbox = $lat >= self::MIN_LAT && $lat <= self::MAX_LAT
            && $lng >= self::MIN_LNG && $lng <= self::MAX_LNG;

        return [
            'lat' => round($lat, 6),
            'lng' => round($lng, 6),
            'format' => $format,
            'in_bbox' => $inBbox,
            'error' => null,
        ];
    }
}
`,
  },
  {
    id: 'ci4-nna-calc',
    path: 'app/Libraries/NnaCalculator.php',
    title: 'NnaCalculator.php — Integrasi PostGIS EPSG:32749',
    language: 'php',
    description:
      'Kalkulator Nearest Neighbor Analysis (Clark & Evans, 1954) untuk CodeIgniter 4 + PostGIS 3.7 dengan uji signifikansi z-score dan p-value dua sisi.',
    content: `<?php

declare(strict_types=1);

namespace App\\Libraries;

use CodeIgniter\\Database\\BaseConnection;

final class NnaCalculator
{
    public const AREA_KAB_CIREBON_M2 = 1075160000.0; // BPS 2026: 1.075,16 km²

    public function __construct(private readonly BaseConnection $db) {}

    /**
     * @return array<string, int|float|string>
     */
    public function computeFromPostgis(float $areaM2 = self::AREA_KAB_CIREBON_M2): array
    {
        $row = $this->db->query('SELECT n_valid, d_obs_m FROM vw_nna_summary_32749')->getRowArray();
        $n = (int) ($row['n_valid'] ?? 0);
        $dObs = (float) ($row['d_obs_m'] ?? 0.0);

        if ($n < 2) {
            return ['n_valid' => $n, 'pola' => 'Belum cukup bukti berbeda dari acak'];
        }

        $dExp = 0.5 / sqrt($n / $areaM2);
        $rn = $dObs / $dExp;
        $se = (0.26136 * sqrt($areaM2)) / $n;
        $z = ($dObs - $dExp) / $se;
        $p = max(0.0, min(1.0, 2.0 * (1.0 - $this->normalCdf(abs($z)))));

        $pola = $p >= 0.05
            ? 'Belum cukup bukti berbeda dari acak'
            : ($rn < 1.0 ? 'Mengelompok' : 'Menyebar');

        return [
            'n_valid' => $n,
            'area_m2' => $areaM2,
            'd_obs_m' => round($dObs, 2),
            'd_exp_m' => round($dExp, 2),
            'rn_index' => round($rn, 4),
            'se_m' => round($se, 2),
            'z_score' => round($z, 4),
            'p_value' => round($p, 6),
            'pola' => $pola,
            'srid' => 32749,
        ];
    }

    private function normalCdf(float $z): float
    {
        return 0.5 * (1.0 + $this->erf($z / M_SQRT2));
    }

    private function erf(float $x): float
    {
        $sign = $x >= 0 ? 1.0 : -1.0;
        $ax = abs($x);
        $t = 1.0 / (1.0 + 0.3275911 * $ax);
        $poly = ((((1.061405429 * $t - 1.453152027) * $t + 1.421413741) * $t - 0.284496736) * $t + 0.254829592) * $t;
        return $sign * (1.0 - $poly * exp(-$ax * $ax));
    }
}
`,
  },
];
