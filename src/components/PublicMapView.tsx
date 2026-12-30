import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  Crosshair,
  Download,
  Layers,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { District, Facility, FacilityType, SummaryStats, TpaProfile } from '../types';
import type { PolygonWithHoles } from '../lib/spatialAnalysis';
import { FACILITY_META, VERIFICATION_LABEL, formatNumberId } from '../utils/kdeRaster';
import { formatCoordLabel, formatCoordPair } from '../lib/coordinateParser';

interface PublicMapViewProps {
  facilities: Facility[];
  districts: District[];
  tpaProfiles: TpaProfile[];
  boundary: PolygonWithHoles;
  summary: SummaryStats;
  onJumpToAnalysis: () => void;
}

const DEFAULT_CENTER: [number, number] = [-6.742, 108.56];
const DEFAULT_ZOOM = 11;

export function PublicMapView({
  facilities,
  districts,
  tpaProfiles,
  boundary,
  summary,
  onJumpToAnalysis,
}: PublicMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const [visibleTypes, setVisibleTypes] = useState<Record<FacilityType, boolean>>({
    TPS: true,
    TPST: true,
    TPS3R: true,
    TPA: true,
    BANK_SAMPAH: false,
  });
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBoundary, setShowBoundary] = useState(true);
  const [showTpaPolygon, setShowTpaPolygon] = useState(true);
  const [basemap, setBasemap] = useState<'osm' | 'light'>('light');
  const [selectedFacility, setSelectedFacility] = useState<Facility | null>(null);
  const [panelOpen, setPanelOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true)
  );

  const filteredFacilities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return facilities.filter((f) => {
      if (f.lat === null || f.lng === null) return false;
      if (!visibleTypes[f.jenis]) return false;
      if (selectedDistrictId !== 'ALL' && String(f.kecamatanId) !== selectedDistrictId) return false;
      if (verificationFilter !== 'ALL' && f.statusVerifikasi !== verificationFilter) return false;
      if (q) {
        const hit =
          f.nama.toLowerCase().includes(q) ||
          f.kode.toLowerCase().includes(q) ||
          f.kecamatanNama.toLowerCase().includes(q) ||
          f.desa.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [facilities, visibleTypes, selectedDistrictId, verificationFilter, searchQuery]);

  // Mount Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);

    const tile = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &copy; OpenStreetMap',
        maxZoom: 16,
      }
    ).addTo(map);

    tileLayerRef.current = tile;
    overlayLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url =
      basemap === 'osm'
        ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
        : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
    const attribution =
      basemap === 'osm'
        ? '&copy; OpenStreetMap contributors'
        : 'Tiles &copy; Esri &copy; OpenStreetMap';
    tileLayerRef.current = L.tileLayer(url, {
      attribution,
      maxZoom: basemap === 'osm' ? 19 : 16,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [basemap]);

  // Draw Kabupaten Cirebon boundary (with Kota Cirebon enclave hole) & TPA Kubangdeleg DMS polygon
  useEffect(() => {
    const group = overlayLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (showBoundary) {
      const rings = boundary.holes ? [boundary.outer, ...boundary.holes] : [boundary.outer];
      L.polygon(rings, {
        color: '#0f6b4e',
        weight: 2,
        opacity: 0.85,
        fillColor: '#0f6b4e',
        fillOpacity: 0.04,
        dashArray: '6 4',
        interactive: false,
      }).addTo(group);
    }

    if (showTpaPolygon) {
      const kubang = tpaProfiles.find((t) => t.batasVertices.length >= 3);
      if (kubang) {
        const latlngs = kubang.batasVertices.map((v) => [v.lat, v.lng] as [number, number]);
        L.polygon(latlngs, {
          color: '#dc2626',
          weight: 2,
          fillColor: '#dc2626',
          fillOpacity: 0.22,
        })
          .bindTooltip('Batas Poligon TPA Kubangdeleg (5 titik DMS)', { sticky: true })
          .addTo(group);
      }
    }
  }, [boundary, showBoundary, showTpaPolygon, tpaProfiles]);

  // Draw interactive facility markers
  useEffect(() => {
    const group = markerLayerRef.current;
    if (!group) return;
    group.clearLayers();

    for (const f of filteredFacilities) {
      if (f.lat === null || f.lng === null) continue;
      const meta = FACILITY_META[f.jenis];
      const isSelected = selectedFacility?.id === f.id;
      const isAnomaly = f.statusVerifikasi === 'anomali_wilayah' || f.isDuplikatKoordinat;

      const marker = L.circleMarker([f.lat, f.lng], {
        radius: f.jenis === 'TPA' ? 9 : f.jenis === 'TPST' ? 7.5 : isSelected ? 8.5 : 5.8,
        fillColor: meta.color,
        color: isSelected ? '#0f172a' : isAnomaly ? '#b45309' : '#ffffff',
        weight: isSelected ? 3 : isAnomaly ? 2.2 : 1.5,
        opacity: 1,
        fillOpacity: f.statusOperasional === 'Tidak Aktif' ? 0.55 : 0.92,
      });

      marker.bindTooltip(`${f.nama} (${f.jenis}) · Kec. ${f.kecamatanNama}`, {
        direction: 'top',
        offset: [0, -6],
      });

      marker.on('click', () => {
        setSelectedFacility(f);
      });

      marker.addTo(group);
    }
  }, [filteredFacilities, selectedFacility]);

  const handleResetView = () => {
    mapRef.current?.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true });
    setSelectedDistrictId('ALL');
    setVerificationFilter('ALL');
    setSearchQuery('');
  };

  const handleFocusDistrict = (idStr: string) => {
    setSelectedDistrictId(idStr);
    if (idStr !== 'ALL') {
      const dist = districts.find((d) => String(d.id) === idStr);
      if (dist) {
        mapRef.current?.setView([dist.lat, dist.lng], 13, { animate: true });
      }
    } else {
      mapRef.current?.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true });
    }
  };

  return (
    <div className="relative flex-1 flex flex-col min-h-0">
      {/* Compact unboxed summary strip above map */}
      <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-700">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatNumberId(summary.totalCatatan)}
            </span>
            <span className="text-slate-500 text-xs">total catatan</span>
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatNumberId(summary.utamaTotal)}
            </span>
            <span className="text-slate-500 text-xs">objek NNA/KDE (TPS, TPST, TPS3R)</span>
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
              {formatNumberId(summary.totalBerkoordinat)}
            </span>
            <span className="text-slate-500 text-xs">berkoordinat</span>
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono font-semibold text-amber-700 tabular-nums">
              {formatNumberId(summary.totalBelumBerkoordinat)}
            </span>
            <span className="text-slate-500 text-xs">belum berkoordinat</span>
          </div>
          {summary.anomalyCount > 0 && (
            <>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">·</span>
              <span className="text-xs text-amber-800 font-medium inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                {summary.anomalyCount} catatan anomali wilayah
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/api/export/geojson"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            GeoJSON
          </a>
          <button
            type="button"
            onClick={onJumpToAnalysis}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Jalankan NNA &amp; KDE
          </button>
        </div>
      </div>

      {/* Main map canvas area */}
      <div className="relative flex-1 min-h-[540px] w-full overflow-hidden">
        <div
          ref={mapContainerRef}
          data-testid="public-leaflet-map"
          className="absolute inset-0 w-full h-full z-0"
        />

        {/* Mobile/Desktop toggle for left filter drawer */}
        {!panelOpen && (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className="absolute top-4 left-4 z-[400] inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-emerald-800" aria-hidden="true" />
            Filter &amp; Lapisan
          </button>
        )}

        {/* Left Layer & Filter Panel */}
        {panelOpen && (
          <aside className="absolute top-3 left-3 z-[400] w-[290px] max-w-[calc(100vw-24px)] max-h-[calc(100%-24px)] overflow-y-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-sm p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">Lapisan &amp; Filter Peta</h2>
              </div>
              <button
                type="button"
                aria-label="Tutup panel filter"
                onClick={() => setPanelOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search */}
            <div className="relative">
              <label htmlFor="map-search-input" className="sr-only">
                Cari nama, kode, atau desa fasilitas
              </label>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="map-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, kode, atau desa..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30 focus:border-emerald-700"
              />
            </div>

            {/* Facility Layers */}
            <div className="flex flex-col gap-2">
              <div className="text-xs font-medium text-slate-500">Jenis fasilitas</div>
              {(['TPS', 'TPST', 'TPS3R', 'TPA'] as FacilityType[]).map((jenis) => {
                const meta = FACILITY_META[jenis];
                const stat = summary.byJenis[jenis];
                return (
                  <label
                    key={jenis}
                    className="flex items-center justify-between gap-2 text-xs text-slate-800 cursor-pointer py-1 px-1.5 rounded hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={visibleTypes[jenis]}
                        onChange={() =>
                          setVisibleTypes((prev) => ({ ...prev, [jenis]: !prev[jenis] }))
                        }
                        className="accent-emerald-800 rounded"
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: meta.color }}
                        aria-hidden="true"
                      />
                      <span className="font-medium">{meta.shortLabel}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {stat.berkoordinat}/{stat.total}
                    </span>
                  </label>
                );
              })}
              <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
                Bank Sampah ({summary.byJenis.BANK_SAMPAH.total} unit) belum memiliki koordinat sehingga dikelola di menu Rekapitulasi &amp; Admin.
              </div>
            </div>

            {/* District & Verification */}
            <div className="flex flex-col gap-2.5">
              <div>
                <label htmlFor="district-filter" className="block text-xs font-medium text-slate-500 mb-1">
                  Kecamatan (40 wilayah)
                </label>
                <select
                  id="district-filter"
                  value={selectedDistrictId}
                  onChange={(e) => handleFocusDistrict(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                >
                  <option value="ALL">Semua kecamatan (40)</option>
                  {districts.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.nama} ({d.wilayahTpa})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="verification-filter" className="block text-xs font-medium text-slate-500 mb-1">
                  Status verifikasi
                </label>
                <select
                  id="verification-filter"
                  value={verificationFilter}
                  onChange={(e) => setVerificationFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                >
                  <option value="ALL">Semua status</option>
                  <option value="terverifikasi">Terverifikasi</option>
                  <option value="belum_terverifikasi">Belum terverifikasi</option>
                  <option value="anomali_wilayah">Anomali wilayah</option>
                </select>
              </div>
            </div>

            {/* Administrative Boundaries & Basemap */}
            <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-500">Referensi &amp; peta dasar</div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBoundary}
                  onChange={() => setShowBoundary((v) => !v)}
                  className="accent-emerald-800 rounded"
                />
                Batas Kab. Cirebon (tanpa Kota)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTpaPolygon}
                  onChange={() => setShowTpaPolygon((v) => !v)}
                  className="accent-emerald-800 rounded"
                />
                Poligon DMS TPA Kubangdeleg
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md mt-1">
                <button
                  type="button"
                  onClick={() => setBasemap('light')}
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    basemap === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Peta Terang
                </button>
                <button
                  type="button"
                  onClick={() => setBasemap('osm')}
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    basemap === 'osm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  OSM Jalan
                </button>
              </div>
            </div>

            {/* Footer count + reset */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-600">
                Menampilkan{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {filteredFacilities.length}
                </strong>{' '}
                titik
              </span>
              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex items-center gap-1 text-emerald-800 font-medium hover:underline cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                Reset
              </button>
            </div>
          </aside>
        )}

        {/* Selected Facility Inspector Drawer */}
        {selectedFacility && (
          <div className="absolute bottom-4 right-4 z-[410] w-[340px] max-w-[calc(100vw-32px)] bg-white border border-slate-200 rounded-xl shadow-md p-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: FACILITY_META[selectedFacility.jenis].color }}
                    aria-hidden="true"
                  />
                  <span>{selectedFacility.jenis}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedFacility.kode}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                  {selectedFacility.nama}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup detail fasilitas"
                onClick={() => setSelectedFacility(null)}
                className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="mt-3 grid grid-cols-[110px_1fr] gap-y-2 gap-x-2 text-xs">
              <dt className="text-slate-500">Wilayah</dt>
              <dd className="text-slate-900 font-medium">
                Kec. {selectedFacility.kecamatanNama}
                {selectedFacility.desa ? `, ${selectedFacility.desa}` : ''}
              </dd>

              <dt className="text-slate-500">Status</dt>
              <dd className="text-slate-900">
                {selectedFacility.statusOperasional}
                <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                <span
                  className={
                    selectedFacility.statusVerifikasi === 'terverifikasi'
                      ? 'text-emerald-700 font-medium'
                      : selectedFacility.statusVerifikasi === 'anomali_wilayah'
                        ? 'text-amber-800 font-medium'
                        : 'text-slate-600'
                  }
                >
                  {VERIFICATION_LABEL[selectedFacility.statusVerifikasi]}
                </span>
              </dd>

              <dt className="text-slate-500">WGS 84</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {formatCoordPair(selectedFacility.lat, selectedFacility.lng)}
              </dd>

              <dt className="text-slate-500">UTM 49S (m)</dt>
              <dd className="font-mono text-slate-700 tabular-nums">
                {selectedFacility.utmEasting !== null && selectedFacility.utmNorthing !== null
                  ? `E ${formatNumberId(selectedFacility.utmEasting, 1)} · N ${formatNumberId(selectedFacility.utmNorthing, 1)}`
                  : '—'}
              </dd>

              <dt className="text-slate-500">Format sumber</dt>
              <dd className="text-slate-700">
                {formatCoordLabel(selectedFacility.formatKoordinat)}
              </dd>

              {selectedFacility.tahunDibangun && (
                <>
                  <dt className="text-slate-500">Tahun / Sarana</dt>
                  <dd className="text-slate-800">
                    {selectedFacility.tahunDibangun}
                    {selectedFacility.jenisSarana ? ` · ${selectedFacility.jenisSarana}` : ''}
                  </dd>
                </>
              )}
            </dl>

            {selectedFacility.isDuplikatKoordinat && (
              <div className="mt-3 p-2.5 bg-amber-50 border border-amber-200 rounded-md text-[11px] text-amber-900">
                Koordinat duplikat dengan fasilitas lain. Sistem menghitung lokasi ini 1× pada NNA &amp; KDE.
              </div>
            )}

            {selectedFacility.catatanAnomali && (
              <div className="mt-2.5 p-2.5 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-700 leading-relaxed">
                {selectedFacility.catatanAnomali}
              </div>
            )}

            <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="truncate pr-2">{selectedFacility.sumberData}</span>
              <button
                type="button"
                onClick={() => {
                  if (selectedFacility.lat !== null && selectedFacility.lng !== null) {
                    mapRef.current?.setView([selectedFacility.lat, selectedFacility.lng], 15, {
                      animate: true,
                    });
                  }
                }}
                className="inline-flex items-center gap-1 text-emerald-800 font-medium shrink-0 hover:underline cursor-pointer"
              >
                <MapPin className="w-3 h-3" aria-hidden="true" />
                Perbesar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
