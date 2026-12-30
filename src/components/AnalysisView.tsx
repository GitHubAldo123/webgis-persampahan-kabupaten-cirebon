import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { RefreshCw } from 'lucide-react';
import type { Facility, SpatialAnalysisPayload } from '../types';
import type { PolygonWithHoles } from '../lib/spatialAnalysis';
import { FACILITY_META, formatNumberId, renderKdeToDataUrl } from '../utils/kdeRaster';

interface AnalysisViewProps {
  facilities: Facility[];
  boundary: PolygonWithHoles;
  refreshTrigger: number;
}

const DEFAULT_CENTER: [number, number] = [-6.742, 108.56];

const SCENARIO_INFO: Record<'S1' | 'S2' | 'S3', { label: string; radiusM: number; role: string }> = {
  S1: { label: 'S1 · 2.000 m', radiusM: 2000, role: 'Pembanding radius sempit' },
  S2: { label: 'S2 · 3.000 m', radiusM: 3000, role: 'Acuan awal PKL' },
  S3: { label: 'S3 · 5.000 m', radiusM: 5000, role: 'Pembanding radius lebar' },
};

export function AnalysisView({ facilities, boundary, refreshTrigger }: AnalysisViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const kdeOverlayRef = useRef<L.ImageOverlay | null>(null);
  const vectorLayerRef = useRef<L.LayerGroup | null>(null);
  const boundaryLayerRef = useRef<L.LayerGroup | null>(null);

  const [scenario, setScenario] = useState<'S1' | 'S2' | 'S3'>('S2');
  const [cellSizeM, setCellSizeM] = useState<number>(250);
  const [opacity, setOpacity] = useState<number>(0.8);
  const [showPoints, setShowPoints] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showNnLines, setShowNnLines] = useState(false);

  const [analysis, setAnalysis] = useState<SpatialAnalysisPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch server-computed NNA + Quartic KDE
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/analysis?scenario=${scenario}&cellSizeM=${cellSizeM}&types=TPS,TPST,TPS3R`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Gagal menghitung analisis spasial di server.');
        return (await res.json()) as SpatialAnalysisPayload;
      })
      .then((data) => {
        setAnalysis(data);
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [scenario, cellSizeM, refreshTrigger]);

  // Mount Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 11,
      zoomControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &copy; OpenStreetMap',
        maxZoom: 16,
      }
    ).addTo(map);

    boundaryLayerRef.current = L.layerGroup().addTo(map);
    vectorLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 120);
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw Kabupaten Cirebon boundary
  useEffect(() => {
    const grp = boundaryLayerRef.current;
    if (!grp) return;
    grp.clearLayers();
    const rings = boundary.holes ? [boundary.outer, ...boundary.holes] : [boundary.outer];
    L.polygon(rings, {
      color: '#0f172a',
      weight: 1.5,
      opacity: 0.65,
      fill: false,
      dashArray: '5 4',
      interactive: false,
    }).addTo(grp);
  }, [boundary]);

  // Render real server-calculated KDE raster ImageOverlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !analysis) return;

    if (kdeOverlayRef.current) {
      map.removeLayer(kdeOverlayRef.current);
      kdeOverlayRef.current = null;
    }

    const dataUrl = renderKdeToDataUrl(analysis.kde, opacity);
    if (dataUrl) {
      const bounds = L.latLngBounds(analysis.kde.meta.boundsLatLng);
      kdeOverlayRef.current = L.imageOverlay(dataUrl, bounds, {
        opacity: 1,
        interactive: false,
      }).addTo(map);
    }
  }, [analysis, opacity]);

  // Draw vector points, nearest-neighbor links, and hotspot peaks
  useEffect(() => {
    const grp = vectorLayerRef.current;
    if (!grp) return;
    grp.clearLayers();

    if (showNnLines && analysis) {
      const byId = new Map(facilities.map((f) => [f.id, f]));
      for (const pair of analysis.nna.nearestNeighbors) {
        const a = byId.get(pair.facilityId);
        const b = byId.get(pair.nearestId);
        if (!a || !b || a.lat === null || a.lng === null || b.lat === null || b.lng === null) continue;
        L.polyline(
          [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
          {
            color: '#0f172a',
            weight: 1,
            opacity: 0.45,
            dashArray: '3 3',
            interactive: false,
          }
        ).addTo(grp);
      }
    }

    if (showPoints) {
      for (const f of facilities) {
        if (f.lat === null || f.lng === null) continue;
        if (!['TPS', 'TPST', 'TPS3R'].includes(f.jenis)) continue;
        const meta = FACILITY_META[f.jenis];
        L.circleMarker([f.lat, f.lng], {
          radius: 3.8,
          fillColor: '#0f172a',
          color: '#ffffff',
          weight: 1,
          fillOpacity: 0.85,
        })
          .bindTooltip(`${f.nama} (${meta.shortLabel}) · Kec. ${f.kecamatanNama}`)
          .addTo(grp);
      }
    }

    if (showHotspots && analysis) {
      for (const hz of analysis.kde.meta.hotspotZones) {
        const icon = L.divIcon({
          className: 'kde-hotspot-label',
          html: `<div style="width:22px;height:22px;border-radius:9999px;background:#7f1d1d;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${hz.rank}</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        L.marker([hz.lat, hz.lng], { icon })
          .bindTooltip(
            `Zona Tinggi #${hz.rank} · Sekitar Kec. ${hz.kecamatanTerdekat} (${hz.densityTitikKm2.toFixed(2)} titik/km²)`
          )
          .addTo(grp);
      }
    }
  }, [analysis, facilities, showPoints, showHotspots, showNnLines]);

  const nna = analysis?.nna;
  const kdeMeta = analysis?.kde.meta;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0">
      {/* Left Analytical Report Panel */}
      <section className="w-full lg:w-[440px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 overflow-y-auto p-5 flex flex-col gap-5">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Analisis NNA &amp; KDE Quartic
          </h1>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Perhitungan sisi server pada proyeksi metrik UTM Zona 49S (EPSG:32749) menggunakan luas poligon resmi Kabupaten Cirebon 1.075,16 km².
          </p>
        </div>

        {/* Scenario Selector */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-slate-600">Skenario radius KDE (Tabel 3 proposal)</div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(['S1', 'S2', 'S3'] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScenario(sc)}
                className={`py-2 px-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  scenario === sc
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {SCENARIO_INFO[sc].label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>{SCENARIO_INFO[scenario].role}</span>
            <label className="inline-flex items-center gap-1.5">
              <span>Sel grid:</span>
              <select
                value={cellSizeM}
                onChange={(e) => setCellSizeM(Number(e.target.value))}
                className="border border-slate-200 rounded px-1.5 py-0.5 text-[11px] bg-white text-slate-800"
              >
                <option value={250}>250 m</option>
                <option value={100}>100 m (Skripsi)</option>
                <option value={400}>400 m</option>
              </select>
            </label>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {error}
          </div>
        )}

        {/* NNA Result Card */}
        <div className="border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Nearest Neighbor Analysis (NNA)</h2>
            {loading && <RefreshCw className="w-3.5 h-3.5 text-emerald-700 animate-spin" aria-label="Menghitung ulang" />}
          </div>

          {nna ? (
            <>
              <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
                <div className="text-[11px] text-slate-500">Keputusan pola persebaran (α = 0,05)</div>
                <div
                  data-testid="nna-pattern-result"
                  className={`text-base font-semibold mt-0.5 ${
                    nna.pola === 'Mengelompok'
                      ? 'text-emerald-800'
                      : nna.pola === 'Menyebar'
                        ? 'text-blue-800'
                        : 'text-slate-700'
                  }`}
                >
                  {nna.pola}
                </div>
                <div className="text-[11px] text-slate-600 mt-1 font-mono tabular-nums">
                  Rn = {formatNumberId(nna.rnIndex, 4)} · z = {formatNumberId(nna.zScore, 4)} ·{' '}
                  {nna.pValue < 0.0001 ? 'p < 0,0001' : `p = ${formatNumberId(nna.pValue, 4)}`}
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs border-t border-slate-100 pt-3">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">n dianalisis</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">{nna.nValidAnalisis}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Duplikat 1×</dt>
                  <dd className="font-mono text-slate-700 tabular-nums">{nna.nDikecualikanDuplikat}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Tanpa koordinat</dt>
                  <dd className="font-mono text-slate-700 tabular-nums">{nna.nDikecualikanTanpaKoordinat}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Luar batas</dt>
                  <dd className="font-mono text-slate-700 tabular-nums">{nna.nDikecualikanLuarBatas}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">d_obs</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">{formatNumberId(nna.dObsM, 1)} m</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">d_exp</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">{formatNumberId(nna.dExpM, 1)} m</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Galat baku (SE)</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">{formatNumberId(nna.standardErrorM, 1)} m</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Luas (A)</dt>
                  <dd className="font-mono text-slate-700 tabular-nums">{formatNumberId(nna.areaKm2, 2)} km²</dd>
                </div>
              </dl>

              <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                Pembanding laporan PKL awal (QGIS, 98 titik): <strong className="font-mono text-slate-700">Rn = 0,852 · p = 0,005</strong> (mengelompok signifikan, 5 zona konsentrasi tinggi).
              </p>
            </>
          ) : (
            <div className="h-32 bg-slate-50 rounded animate-pulse" />
          )}
        </div>

        {/* KDE Jenks Classes */}
        {kdeMeta && (
          <div className="border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">KDE Quartic (3 Kelas Jenks)</h2>
              <span className="text-[11px] font-mono text-slate-500">{kdeMeta.unit}</span>
            </div>

            <div className="flex flex-col gap-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-4 h-3 rounded-xs border border-black/10" style={{ backgroundColor: '#fde047' }} aria-hidden="true" />
                  Rendah
                </span>
                <span className="font-mono text-slate-700 tabular-nums">
                  &le; {formatNumberId(kdeMeta.breaks[0], 3)} ({kdeMeta.classCounts.rendah} sel)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-4 h-3 rounded-xs border border-black/10" style={{ backgroundColor: '#f97316' }} aria-hidden="true" />
                  Sedang
                </span>
                <span className="font-mono text-slate-700 tabular-nums">
                  {formatNumberId(kdeMeta.breaks[0], 3)} – {formatNumberId(kdeMeta.breaks[1], 3)} ({kdeMeta.classCounts.sedang} sel)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-4 h-3 rounded-xs border border-black/10" style={{ backgroundColor: '#dc2626' }} aria-hidden="true" />
                  Tinggi
                </span>
                <span className="font-mono text-slate-700 tabular-nums">
                  &gt; {formatNumberId(kdeMeta.breaks[1], 3)} ({kdeMeta.classCounts.tinggi} sel)
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex justify-between font-mono tabular-nums">
              <span>Grid: {kdeMeta.cols}×{kdeMeta.rows} ({kdeMeta.cellSizeM}m)</span>
              <span>Maks: {formatNumberId(kdeMeta.maxDensity, 3)}</span>
            </div>

            {kdeMeta.hotspotZones.length > 0 && (
              <div className="border-t border-slate-100 pt-2.5">
                <div className="text-xs font-medium text-slate-700 mb-1.5">Puncak zona konsentrasi tinggi</div>
                <ol className="flex flex-col gap-1 text-xs">
                  {kdeMeta.hotspotZones.map((hz) => (
                    <li key={hz.rank} className="flex items-center justify-between text-slate-700">
                      <span>
                        <strong className="font-mono text-red-800 mr-1.5">{hz.rank}.</strong>
                        Sekitar Kec. {hz.kecamatanTerdekat}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                        {formatNumberId(hz.densityTitikKm2, 2)} t/km²
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {/* Map Layer Display Controls */}
        <div className="flex flex-col gap-2.5 text-xs text-slate-700">
          <label className="flex items-center justify-between gap-3">
            <span>Opasitas raster KDE</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-36 accent-emerald-800"
            />
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showPoints}
              onChange={() => setShowPoints((v) => !v)}
              className="accent-emerald-800"
            />
            Tampilkan titik fasilitas analisis (TPS/TPST/TPS3R)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showHotspots}
              onChange={() => setShowHotspots((v) => !v)}
              className="accent-emerald-800"
            />
            Tampilkan penanda puncak konsentrasi (1–5)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showNnLines}
              onChange={() => setShowNnLines((v) => !v)}
              className="accent-emerald-800"
            />
            Tampilkan garis jarak ke tetangga terdekat (d_i)
          </label>
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Keterbatasan: jarak menggunakan garis lurus (Euclidean) pada UTM 49S, bukan jarak tempuh jalan. Verifikasi QGIS: kalikan output heatmap <em>Raw</em> dengan <code className="font-mono bg-slate-100 px-1 rounded">3/(π·r²)</code>.
        </p>
      </section>

      {/* Right KDE Raster Leaflet Map */}
      <div className="relative flex-1 min-h-[480px] bg-slate-100">
        <div
          ref={mapContainerRef}
          data-testid="analysis-leaflet-map"
          className="absolute inset-0 w-full h-full z-0"
        />
        {kdeMeta && (
          <div className="absolute bottom-5 left-4 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-sm px-3.5 py-2.5 text-xs">
            <div className="font-semibold text-slate-900 mb-1.5">
              Kepadatan KDE (r = {formatNumberId(kdeMeta.radiusM)} m · {kdeMeta.unit})
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-yellow-300 border border-black/10" aria-hidden="true" />
                Rendah
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-orange-500 border border-black/10" aria-hidden="true" />
                Sedang
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-red-600 border border-black/10" aria-hidden="true" />
                Tinggi
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
