import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCoordinateString,
  wgs84ToUtm49S,
  utm49SToWgs84,
} from './coordinateParser';
import {
  calculateNna,
  calculateKde,
  jenksBreaks3,
  KABUPATEN_CIREBON_AREA_M2,
} from './spatialAnalysis';
import { parseFacilityImportText, SAMPLE_IMPORT_CSV } from './facilityImporter';
import {
  CIREBON_DISTRICTS,
  CIREBON_BOUNDARY_POLYGON,
  TPA_PROFILES,
  buildInitialFacilities,
} from '../data/cirebonSeed';

test('CoordinateParser parses DD comma, DD space-separated, semicolon ID, and DMS formats', () => {
  const c1 = parseCoordinateString('-6.741038, 108.411562');
  assert.equal(c1.format, 'DD_COMMA');
  assert.equal(c1.lat, -6.741038);
  assert.equal(c1.lng, 108.411562);
  assert.equal(c1.inCirebonBbox, true);

  const c2 = parseCoordinateString('-6.866485 108.614332');
  assert.equal(c2.format, 'DD_SPACE');
  assert.equal(c2.lat, -6.866485);
  assert.equal(c2.lng, 108.614332);
  assert.equal(c2.inCirebonBbox, true);

  const c3 = parseCoordinateString(`06°52'44,48" S 108°39'33,91" E`);
  assert.equal(c3.format, 'DMS');
  assert.ok(c3.lat !== null && Math.abs(c3.lat - -6.879022) < 0.0001);
  assert.ok(c3.lng !== null && Math.abs(c3.lng - 108.659419) < 0.0001);
  assert.equal(c3.inCirebonBbox, true);

  const c4 = parseCoordinateString('-6,741038; 108,411562');
  assert.equal(c4.format, 'DD_SEMICOLON');
  assert.equal(c4.lat, -6.741038);

  const bad = parseCoordinateString('bukan koordinat');
  assert.equal(bad.format, 'INVALID');
  assert.ok(bad.errors.length > 0);
});

test('WGS 84 <-> UTM Zone 49S round-trip preserves sub-meter accuracy', () => {
  const origLat = -6.741038;
  const origLng = 108.411562;
  const utm = wgs84ToUtm49S(origLat, origLng);
  // Kabupaten Cirebon sits around Easting ~214,000m, Northing ~9,254,000m in UTM 49S
  assert.ok(utm.easting > 190000 && utm.easting < 270000);
  assert.ok(utm.northing > 9220000 && utm.northing < 9290000);

  const back = utm49SToWgs84(utm.easting, utm.northing);
  assert.ok(Math.abs(back.lat - origLat) < 1e-6);
  assert.ok(Math.abs(back.lng - origLng) < 1e-6);
});

test('Seed dataset matches exact Lampiran 2, Lampiran 3, and Lampiran 4 thesis counts', () => {
  assert.equal(CIREBON_DISTRICTS.length, 40);
  const facilities = buildInitialFacilities();
  assert.equal(facilities.length, 248);

  const tps = facilities.filter((f) => f.jenis === 'TPS');
  const tpst = facilities.filter((f) => f.jenis === 'TPST');
  const tps3r = facilities.filter((f) => f.jenis === 'TPS3R');
  const tpa = facilities.filter((f) => f.jenis === 'TPA');
  const bank = facilities.filter((f) => f.jenis === 'BANK_SAMPAH');

  assert.equal(tps.length, 158);
  assert.equal(tps.filter((f) => f.lat !== null).length, 77);
  assert.equal(tps.filter((f) => f.lat === null).length, 81);
  assert.equal(tpst.length, 5);
  assert.equal(tpst.filter((f) => f.lat !== null).length, 5);
  assert.equal(tps3r.length, 17);
  assert.equal(tps3r.filter((f) => f.lat !== null).length, 17);
  assert.equal(tps3r.filter((f) => f.statusOperasional === 'Aktif').length, 5);
  assert.equal(tps3r.filter((f) => f.statusOperasional === 'Tidak Aktif').length, 12);
  assert.equal(tpa.length, 2);
  assert.equal(bank.length, 66);
  assert.equal(bank.filter((f) => f.lat !== null).length, 0);
  assert.equal(bank.filter((f) => f.statusOperasional === 'Aktif').length, 47);
  assert.equal(bank.filter((f) => f.statusOperasional === 'Vakum').length, 7);
  assert.equal(bank.filter((f) => f.statusOperasional === 'Nonaktif').length, 12);

  const totalBankKg = bank.reduce((sum, b) => sum + (b.kapasitasKgBulan ?? 0), 0);
  assert.ok(Math.abs(totalBankKg - 59575.46) < 0.05);

  // Verify TPA many-to-many rules: Mundu in both, Tengah Tani in neither
  const gs = TPA_PROFILES[0];
  const kd = TPA_PROFILES[1];
  assert.equal(gs.kecamatanLayananNama.length, 22);
  assert.equal(kd.kecamatanLayananNama.length, 18);
  assert.ok(gs.kecamatanLayananNama.includes('Mundu'));
  assert.ok(kd.kecamatanLayananNama.includes('Mundu'));
  assert.ok(!gs.kecamatanLayananNama.includes('Tengah Tani'));
  assert.ok(!kd.kecamatanLayananNama.includes('Tengah Tani'));
});

test('NNA and Quartic KDE produce valid Clark-Evans metrics and 3-class Jenks breaks', () => {
  const facilities = buildInitialFacilities();
  const nna = calculateNna(facilities, {
    includedTypes: ['TPS', 'TPST', 'TPS3R'],
    areaM2: KABUPATEN_CIREBON_AREA_M2,
    polygon: CIREBON_BOUNDARY_POLYGON,
  });

  // Deduplicates 1 coordinate pair (99 -> 98) just like thesis PKL!
  assert.equal(nna.nTotalKandidat, 180);
  assert.equal(nna.nDikecualikanTanpaKoordinat, 81);
  assert.ok(nna.nDikecualikanDuplikat >= 1);
  assert.ok(nna.nValidAnalisis >= 95 && nna.nValidAnalisis <= 99);
  assert.ok(nna.rnIndex > 0 && nna.rnIndex < 2);
  assert.ok(nna.pValue >= 0 && nna.pValue <= 1);
  assert.equal(nna.sridAnalisis, 32749);

  const kde = calculateKde(facilities, {
    scenarioId: 'S2',
    radiusM: 3000,
    cellSizeM: 400,
    polygon: CIREBON_BOUNDARY_POLYGON,
    districts: CIREBON_DISTRICTS,
  });
  assert.equal(kde.meta.kernel, 'Quartic (Biweight)');
  assert.equal(kde.meta.unit, 'titik/km²');
  assert.ok(kde.meta.maxDensity > 0);
  assert.ok(kde.meta.breaks[0] <= kde.meta.breaks[1]);
  assert.ok(kde.meta.breaks[1] <= kde.meta.breaks[2]);

  const breaks = jenksBreaks3([1, 2, 2.5, 10, 11, 12, 40, 42, 45]);
  assert.ok(breaks[0] < breaks[1] && breaks[1] < breaks[2]);
});

test('FacilityImporter detects swapped Sitiwinangun/Jamblang, wrong Karangreja district, DMS, and duplicate coords', () => {
  const existing = buildInitialFacilities();
  const preview = parseFacilityImportText(SAMPLE_IMPORT_CSV, CIREBON_DISTRICTS, existing);
  assert.equal(preview.length, 5);

  // Row 1: Sitiwinangun/Jamblang swapped
  assert.equal(preview[0].isAnomalySwapped, true);
  assert.equal(preview[0].kecamatanResolved, 'Jamblang');
  assert.equal(preview[0].desaResolved, 'Sitiwinangun');

  // Row 2: Karangreja in Kaliwedi -> Suranenggala + space-separated coord
  assert.equal(preview[1].isAnomalyWrongDistrict, true);
  assert.equal(preview[1].kecamatanResolved, 'Suranenggala');
  assert.equal(preview[1].formatKoordinat, 'DD_SPACE');

  // Row 3: DMS
  assert.equal(preview[2].formatKoordinat, 'DMS');

  // Row 4: Duplicate Gunung Santri coord
  assert.equal(preview[3].isDuplicate, true);
});
