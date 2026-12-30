import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import { X } from 'lucide-react';
import type {
  District,
  Facility,
  FacilityType,
  OperationalStatus,
  VerificationStatus,
} from '../types';
import { formatCoordLabel, parseCoordinateString } from '../lib/coordinateParser';
import { formatNumberId } from '../utils/kdeRaster';

interface FacilityFormModalProps {
  open: boolean;
  editing: Facility | null;
  districts: District[];
  authToken: string;
  onClose: () => void;
  onSaved: () => void;
}

export function FacilityFormModal({
  open,
  editing,
  districts,
  authToken,
  onClose,
  onSaved,
}: FacilityFormModalProps) {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  const [nama, setNama] = useState('');
  const [jenis, setJenis] = useState<FacilityType>('TPS');
  const [kecamatanId, setKecamatanId] = useState<string>('');
  const [desa, setDesa] = useState('');
  const [rawKoordinat, setRawKoordinat] = useState('');
  const [statusOperasional, setStatusOperasional] = useState<OperationalStatus>('Aktif');
  const [statusVerifikasi, setStatusVerifikasi] = useState<VerificationStatus>('belum_terverifikasi');
  const [tahunDibangun, setTahunDibangun] = useState('');
  const [jenisSarana, setJenisSarana] = useState('');
  const [catatanAnomali, setCatatanAnomali] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setNama(editing.nama);
      setJenis(editing.jenis);
      setKecamatanId(editing.kecamatanId ? String(editing.kecamatanId) : '');
      setDesa(editing.desa);
      setRawKoordinat(editing.rawKoordinat);
      setStatusOperasional(editing.statusOperasional);
      setStatusVerifikasi(editing.statusVerifikasi);
      setTahunDibangun(editing.tahunDibangun ? String(editing.tahunDibangun) : '');
      setJenisSarana(editing.jenisSarana ?? '');
      setCatatanAnomali(editing.catatanAnomali ?? '');
    } else {
      setNama('');
      setJenis('TPS');
      setKecamatanId(districts[0] ? String(districts[0].id) : '');
      setDesa('');
      setRawKoordinat('');
      setStatusOperasional('Aktif');
      setStatusVerifikasi('belum_terverifikasi');
      setTahunDibangun('');
      setJenisSarana('');
      setCatatanAnomali('');
    }
  }, [open, editing, districts]);

  const parsedCoord = useMemo(() => parseCoordinateString(rawKoordinat), [rawKoordinat]);

  // Mount interactive Leaflet map picker
  useEffect(() => {
    if (!open || !mapDivRef.current) return;
    const initCenter: [number, number] =
      editing?.lat && editing?.lng ? [editing.lat, editing.lng] : [-6.742, 108.54];
    const map = L.map(mapDivRef.current, {
      center: initCenter,
      zoom: editing?.lat ? 14 : 11,
      preferCanvas: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setRawKoordinat(`${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`);
    });

    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [open, editing]);

  // Update picker pin whenever parsed coordinate changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      map.removeLayer(markerRef.current);
      markerRef.current = null;
    }
    if (parsedCoord.lat !== null && parsedCoord.lng !== null) {
      markerRef.current = L.circleMarker([parsedCoord.lat, parsedCoord.lng], {
        radius: 8,
        fillColor: '#0f6b4e',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.95,
      }).addTo(map);
    }
  }, [parsedCoord.lat, parsedCoord.lng]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nama.trim().length < 2) {
      setError('Nama fasilitas minimal 2 karakter.');
      return;
    }
    if (parsedCoord.errors.length > 0) {
      setError(parsedCoord.errors[0]);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nama: nama.trim(),
        jenis,
        kecamatanId: kecamatanId ? Number(kecamatanId) : null,
        desa: desa.trim(),
        rawKoordinat: rawKoordinat.trim(),
        statusOperasional,
        statusVerifikasi,
        tahunDibangun: tahunDibangun ? Number(tahunDibangun) : null,
        jenisSarana: jenisSarana.trim() || null,
        catatanAnomali: catatanAnomali.trim() || null,
      };
      const url = editing ? `/api/facilities/${editing.id}` : '/api/facilities';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Gagal menyimpan data fasilitas.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="facility-form-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="facility-form-title" className="text-base font-semibold text-slate-900">
              {editing ? `Ubah Data: ${editing.kode}` : 'Tambah Fasilitas Baru'}
            </h2>
            <p className="text-xs text-slate-500">
              Mendukung format DD koma, DD spasi tanpa koma, titik koma ID, DMS, atau klik langsung pada peta.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup form fasilitas"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-3">
            <div>
              <label htmlFor="f-nama" className="block text-xs font-medium text-slate-700 mb-1">
                Nama fasilitas *
              </label>
              <input
                id="f-nama"
                type="text"
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Contoh: TPS3R Sitiwinangun"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-jenis" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis fasilitas
                </label>
                <select
                  id="f-jenis"
                  value={jenis}
                  onChange={(e) => setJenis(e.target.value as FacilityType)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="TPS">TPS</option>
                  <option value="TPST">TPST</option>
                  <option value="TPS3R">TPS3R</option>
                  <option value="TPA">TPA</option>
                  <option value="BANK_SAMPAH">Bank Sampah</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Status operasional
                </label>
                <select
                  id="f-status"
                  value={statusOperasional}
                  onChange={(e) => setStatusOperasional(e.target.value as OperationalStatus)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif</option>
                  <option value="Vakum">Vakum</option>
                  <option value="Nonaktif">Nonaktif</option>
                  <option value="Belum Diketahui">Belum Diketahui</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-kec" className="block text-xs font-medium text-slate-700 mb-1">
                  Kecamatan
                </label>
                <select
                  id="f-kec"
                  value={kecamatanId}
                  onChange={(e) => setKecamatanId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Belum tercantum</option>
                  {districts.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-desa" className="block text-xs font-medium text-slate-700 mb-1">
                  Desa / Kelurahan
                </label>
                <input
                  id="f-desa"
                  type="text"
                  value={desa}
                  onChange={(e) => setDesa(e.target.value)}
                  placeholder="Contoh: Sitiwinangun"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label htmlFor="f-coord" className="block text-xs font-medium text-slate-700 mb-1">
                Koordinat sumber (DD koma, spasi, atau DMS)
              </label>
              <input
                id="f-coord"
                type="text"
                value={rawKoordinat}
                onChange={(e) => setRawKoordinat(e.target.value)}
                placeholder='-6.866485 108.614332 atau 06°52&apos;44,48" S 108°39&apos;33,91" E'
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
              />
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-500">
                <span>Uji cepat:</span>
                <button
                  type="button"
                  onClick={() => setRawKoordinat('-6.866485 108.614332')}
                  className="text-emerald-800 hover:underline cursor-pointer"
                >
                  Spasi tanpa koma
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setRawKoordinat(`06°52'44,48" S 108°39'33,91" E`)}
                  className="text-emerald-800 hover:underline cursor-pointer"
                >
                  Format DMS
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setRawKoordinat('')}
                  className="text-slate-600 hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
              {/* Live CoordinateParser output */}
              <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md text-[11px] font-mono">
                <div className="text-slate-600">
                  Format terdeteksi: <strong className="text-slate-900">{formatCoordLabel(parsedCoord.format)}</strong>
                </div>
                {parsedCoord.lat !== null && parsedCoord.lng !== null && (
                  <div className="text-emerald-800 mt-0.5 tabular-nums">
                    WGS 84: {parsedCoord.lat.toFixed(6)}, {parsedCoord.lng.toFixed(6)}
                    <br />
                    UTM 49S: E {formatNumberId(parsedCoord.utmEasting ?? 0, 1)} · N{' '}
                    {formatNumberId(parsedCoord.utmNorthing ?? 0, 1)} m
                  </div>
                )}
                {parsedCoord.warnings.map((w) => (
                  <div key={w} className="font-sans text-amber-800 mt-1">{w}</div>
                ))}
                {parsedCoord.errors.map((err) => (
                  <div key={err} className="font-sans text-red-700 mt-1">{err}</div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-verif" className="block text-xs font-medium text-slate-700 mb-1">
                  Status verifikasi
                </label>
                <select
                  id="f-verif"
                  value={statusVerifikasi}
                  onChange={(e) => setStatusVerifikasi(e.target.value as VerificationStatus)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="belum_terverifikasi">Belum terverifikasi</option>
                  <option value="terverifikasi">Terverifikasi</option>
                  <option value="anomali_wilayah">Anomali wilayah</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-tahun" className="block text-xs font-medium text-slate-700 mb-1">
                  Tahun dibangun (opsional)
                </label>
                <input
                  id="f-tahun"
                  type="number"
                  min={1980}
                  max={2035}
                  value={tahunDibangun}
                  onChange={(e) => setTahunDibangun(e.target.value)}
                  placeholder="2023"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label htmlFor="f-sarana" className="block text-xs font-medium text-slate-700 mb-1">
                Jenis sarana (opsional)
              </label>
              <input
                id="f-sarana"
                type="text"
                value={jenisSarana}
                onChange={(e) => setJenisSarana(e.target.value)}
                placeholder="Hanggar 3R + Mesin Pencacah"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="f-catatan" className="block text-xs font-medium text-slate-700 mb-1">
                Catatan / keterangan anomali
              </label>
              <input
                id="f-catatan"
                type="text"
                value={catatanAnomali}
                onChange={(e) => setCatatanAnomali(e.target.value)}
                placeholder="Opsional..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {/* Right Map Picker */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-medium text-slate-700">
              Pemilih titik lokasi (klik peta untuk mengisi koordinat)
            </div>
            <div ref={mapDivRef} className="h-[320px] md:h-full min-h-[280px] rounded-lg border border-slate-200 overflow-hidden" />
          </div>

          {error && (
            <div className="md:col-span-2 p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="md:col-span-2 flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Tambahkan Fasilitas'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
