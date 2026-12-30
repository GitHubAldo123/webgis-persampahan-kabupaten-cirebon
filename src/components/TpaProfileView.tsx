import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, Check, MapPin } from 'lucide-react';
import type { District, TpaProfile } from '../types';
import { formatNumberId } from '../utils/kdeRaster';

interface TpaProfileViewProps {
  tpaProfiles: TpaProfile[];
  districts: District[];
  authToken: string | null;
  onCoverageUpdated: (profiles: TpaProfile[], districts: District[]) => void;
}

export function TpaProfileView({
  tpaProfiles,
  districts,
  authToken,
  onCoverageUpdated,
}: TpaProfileViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  const [savingId, setSavingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [-6.81, 108.53],
      zoom: 11,
      preferCanvas: true,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 120);
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const grp = layerRef.current;
    if (!grp) return;
    grp.clearLayers();

    for (const tpa of tpaProfiles) {
      L.circleMarker([tpa.lat, tpa.lng], {
        radius: 9,
        fillColor: '#dc2626',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.95,
      })
        .bindTooltip(`${tpa.nama} (${tpa.timbulanNilai} ${tpa.timbulanSatuan})`)
        .addTo(grp);

      if (tpa.batasVertices.length >= 3) {
        L.polygon(
          tpa.batasVertices.map((v) => [v.lat, v.lng] as [number, number]),
          {
            color: '#991b1b',
            weight: 2,
            fillColor: '#dc2626',
            fillOpacity: 0.25,
          }
        )
          .bindTooltip(`Poligon Batas ${tpa.nama} (5 titik DMS)`)
          .addTo(grp);
      }
    }
  }, [tpaProfiles]);

  const handleToggleDistrict = async (tpa: TpaProfile, districtId: number) => {
    if (!authToken) return;
    setSavingId(tpa.id);
    setFeedback(null);
    const has = tpa.kecamatanLayananIds.includes(districtId);
    const nextIds = has
      ? tpa.kecamatanLayananIds.filter((id) => id !== districtId)
      : [...tpa.kecamatanLayananIds, districtId];

    try {
      const res = await fetch(`/api/tpa/${tpa.id}/coverage`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ kecamatanIds: nextIds }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? 'Gagal menyimpan relasi wilayah layanan.');
      }
      const data = await res.json();
      onCoverageUpdated(data.tpaProfiles, data.districts);
      setFeedback(`Wilayah layanan ${tpa.nama} berhasil diperbarui.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal memperbarui.');
    } finally {
      setSavingId(null);
    }
  };

  const overlapDistricts = districts.filter((d) => d.wilayahTpa === 'Keduanya');
  const unassignedDistricts = districts.filter((d) => d.wilayahTpa === 'Belum Tercatat');

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-[1280px] mx-auto px-4 lg:px-8 py-6 flex flex-col gap-6">
        <div className="border-b border-slate-200 pb-4">
          <h1 className="text-xl font-semibold text-slate-900">
            Profil TPA &amp; Relasi Many-to-Many Wilayah Layanan
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Data pendukung di luar analisis utama NNA/KDE (Lampiran 3). Perhatikan perbedaan satuan timbulan antara Gunung Santri (<strong className="font-mono">m³/hari</strong>) dan Kubangdeleg (<strong className="font-mono">ton/hari</strong>).
          </p>
        </div>

        {/* Highlighted many-to-many findings */}
        {(overlapDistricts.length > 0 || unassignedDistricts.length > 0) && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 flex flex-col gap-1.5">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" aria-hidden="true" />
              Temuan Relasi Wilayah Layanan TPA
            </div>
            <p className="leading-relaxed">
              {overlapDistricts.length > 0 && (
                <span>
                  Tercatat di <strong>kedua TPA</strong>:{' '}
                  <strong>{overlapDistricts.map((d) => d.nama).join(', ')}</strong>.{' '}
                </span>
              )}
              {unassignedDistricts.length > 0 && (
                <span>
                  Belum tercatat di salah satu TPA:{' '}
                  <strong>{unassignedDistricts.map((d) => d.nama).join(', ')}</strong>.
                </span>
              )}
            </p>
          </div>
        )}

        {/* Side-by-side TPA Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {tpaProfiles.map((tpa) => (
            <article key={tpa.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs text-slate-500 font-mono">{tpa.kode} · {tpa.dasarHukum}</div>
                  <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{tpa.nama}</h2>
                  <p className="text-xs text-slate-600 mt-0.5">{tpa.lokasi}</p>
                </div>
                <button
                  type="button"
                  onClick={() => mapRef.current?.setView([tpa.lat, tpa.lng], tpa.batasVertices.length > 0 ? 15 : 13, { animate: true })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  Lihat lokasi
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 py-1">
                <div>
                  <div className="text-[11px] text-slate-500">Sampah masuk per hari</div>
                  <div className="text-xl font-semibold font-mono text-slate-900 tabular-nums">
                    ±{formatNumberId(tpa.timbulanNilai)} <span className="text-sm font-normal text-slate-600">{tpa.timbulanSatuan}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Luas lahan</div>
                  <div className="text-xl font-semibold font-mono text-slate-900 tabular-nums">
                    ±{formatNumberId(tpa.luasHa, 2)} <span className="text-sm font-normal text-slate-600">ha</span>
                  </div>
                  {tpa.luasEfektifHa && (
                    <div className="text-[11px] text-slate-500">
                      Efektif {formatNumberId(tpa.luasEfektifHa, 1)} ha · terisi {formatNumberId(tpa.luasTerisiHa ?? 0, 1)} ha
                    </div>
                  )}
                </div>
              </div>

              <dl className="grid grid-cols-[130px_1fr] gap-y-2 gap-x-3 text-xs border-t border-slate-100 pt-3">
                <dt className="text-slate-500">Riwayat</dt>
                <dd className="text-slate-800">{tpa.riwayatOperasional}</dd>
                <dt className="text-slate-500">Metode saat ini</dt>
                <dd className="text-slate-800">{tpa.metode}</dd>
                <dt className="text-slate-500">Alat berat</dt>
                <dd className="text-slate-800">{tpa.alatBerat}</dd>
                <dt className="text-slate-500">Pengolahan lindi</dt>
                <dd className="text-slate-800">{tpa.pengolahanLindi}</dd>
                <dt className="text-slate-500">Fasilitas di area</dt>
                <dd className="text-slate-800">{tpa.fasilitasDalamArea}</dd>
                <dt className="text-slate-500">Koordinat acuan</dt>
                <dd className="font-mono text-slate-800 tabular-nums">
                  {tpa.lat.toFixed(6)}, {tpa.lng.toFixed(6)}
                  <div className="font-sans text-[11px] text-slate-500 mt-0.5">{tpa.catatanKoordinat}</div>
                </dd>
                <dt className="text-slate-500">Wilayah layanan</dt>
                <dd className="text-slate-800">
                  <strong>{tpa.kecamatanLayananNama.length} kecamatan:</strong>{' '}
                  {tpa.kecamatanLayananNama.join(', ')}
                </dd>
              </dl>

              {tpa.batasVertices.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <div className="text-xs font-medium text-slate-700 mb-2">
                    5 Titik Batas Poligon (Format Sumber DMS &rarr; WGS 84)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="py-1 px-2 text-left font-medium">Titik</th>
                          <th className="py-1 px-2 text-left font-medium">DMS Sumber</th>
                          <th className="py-1 px-2 text-right font-medium">WGS 84 (DD)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {tpa.batasVertices.map((v) => (
                          <tr key={v.urutan}>
                            <td className="py-1 px-2 text-slate-600">B{v.urutan}</td>
                            <td className="py-1 px-2 text-slate-800">{v.dms}</td>
                            <td className="py-1 px-2 text-right text-slate-700">
                              {v.lat.toFixed(6)}, {v.lng.toFixed(6)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>

        {/* Embedded Leaflet Location & Polygon Map */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Peta Lokasi TPA &amp; Poligon Batas DMS Kubangdeleg
            </h2>
            <span className="text-xs text-slate-500">Klik tombol &ldquo;Lihat lokasi&rdquo; di atas untuk memfokuskan</span>
          </div>
          <div ref={mapContainerRef} className="h-[340px] w-full" />
        </div>

        {/* Many-to-many Matrix Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Matriks Relasi Many-to-Many Kecamatan &harr; TPA
              </h2>
              <p className="text-xs text-slate-500">
                {authToken
                  ? 'Mode Admin aktif: klik tanda centang untuk mengubah relasi wilayah layanan TPA.'
                  : 'Masuk sebagai Admin untuk mengubah relasi wilayah layanan TPA.'}
              </p>
            </div>
            {feedback && (
              <span className="text-xs font-medium text-emerald-800">{feedback}</span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Kecamatan</th>
                  <th className="py-2.5 px-4 font-medium text-center">TPA Gunung Santri</th>
                  <th className="py-2.5 px-4 font-medium text-center">TPA Kubangdeleg</th>
                  <th className="py-2.5 px-4 font-medium">Status Cakupan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {districts.map((d) => {
                  const gs = tpaProfiles[0]?.kecamatanLayananIds.includes(d.id) ?? false;
                  const kd = tpaProfiles[1]?.kecamatanLayananIds.includes(d.id) ?? false;
                  return (
                    <tr
                      key={d.id}
                      className={
                        d.wilayahTpa === 'Keduanya'
                          ? 'bg-amber-50/60'
                          : d.wilayahTpa === 'Belum Tercatat'
                            ? 'bg-red-50/60'
                            : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="py-2 px-4 font-medium text-slate-900">{d.nama}</td>
                      <td className="py-2 px-4 text-center">
                        <button
                          type="button"
                          disabled={!authToken || savingId !== null}
                          onClick={() => handleToggleDistrict(tpaProfiles[0], d.id)}
                          aria-label={`${gs ? 'Hapus' : 'Tambahkan'} ${d.nama} pada TPA Gunung Santri`}
                          className={`inline-flex items-center justify-center w-6 h-6 rounded border transition-colors ${
                            gs
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          } ${authToken ? 'cursor-pointer hover:opacity-85' : 'opacity-70 cursor-default'}`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                      <td className="py-2 px-4 text-center">
                        <button
                          type="button"
                          disabled={!authToken || savingId !== null}
                          onClick={() => handleToggleDistrict(tpaProfiles[1], d.id)}
                          aria-label={`${kd ? 'Hapus' : 'Tambahkan'} ${d.nama} pada TPA Kubangdeleg`}
                          className={`inline-flex items-center justify-center w-6 h-6 rounded border transition-colors ${
                            kd
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          } ${authToken ? 'cursor-pointer hover:opacity-85' : 'opacity-70 cursor-default'}`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                      <td className="py-2 px-4">
                        {d.wilayahTpa === 'Keduanya' ? (
                          <span className="text-amber-800 font-medium">Overlap (kedua TPA)</span>
                        ) : d.wilayahTpa === 'Belum Tercatat' ? (
                          <span className="text-red-700 font-medium">Belum tercatat</span>
                        ) : (
                          <span className="text-slate-600">{d.wilayahTpa}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
