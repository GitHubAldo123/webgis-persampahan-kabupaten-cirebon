import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AuditLogEntry,
  District,
  Facility,
  ImportPreviewRow,
  SummaryStats,
} from '../types';
import { SAMPLE_IMPORT_CSV } from '../lib/facilityImporter';
import { BLUEPRINT_FILES } from '../data/blueprints';
import { VERIFICATION_LABEL, formatNumberId } from '../utils/kdeRaster';
import { formatCoordLabel } from '../lib/coordinateParser';
import { FacilityFormModal } from './FacilityFormModal';

interface AdminConsoleViewProps {
  facilities: Facility[];
  districts: District[];
  summary: SummaryStats;
  authToken: string;
  username: string;
  onDataChanged: () => void;
  onLogout: () => void;
}

type AdminTab = 'fasilitas' | 'impor' | 'blueprint' | 'audit';

export function AdminConsoleView({
  facilities,
  districts,
  summary,
  authToken,
  username,
  onDataChanged,
  onLogout,
}: AdminConsoleViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('fasilitas');
  const [search, setSearch] = useState('');
  const [jenisFilter, setJenisFilter] = useState('ALL');
  const [onlyAnomaly, setOnlyAnomaly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Facility | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Import tab state
  const [csvText, setCsvText] = useState(SAMPLE_IMPORT_CSV);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [importBusy, setImportBusy] = useState(false);

  // Blueprint tab state
  const [selectedBlueprintId, setSelectedBlueprintId] = useState(BLUEPRINT_FILES[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    fetch('/api/audit-logs', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : { logs: [] }))
      .then((data) => setAuditLogs(data.logs ?? []))
      .catch(() => {});
  }, [activeTab, authToken]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return facilities.filter((f) => {
      if (jenisFilter !== 'ALL' && f.jenis !== jenisFilter) return false;
      if (
        onlyAnomaly &&
        f.statusVerifikasi !== 'anomali_wilayah' &&
        !f.isDuplikatKoordinat &&
        f.formatKoordinat !== 'DD_SPACE' &&
        f.formatKoordinat !== 'DMS'
      ) {
        return false;
      }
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
  }, [facilities, search, jenisFilter, onlyAnomaly]);

  const handleDelete = async (f: Facility) => {
    setStatusMsg(null);
    const res = await fetch(`/api/facilities/${f.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setStatusMsg(`Berhasil menghapus ${f.nama} (${f.kode}).`);
      onDataChanged();
    } else {
      const body = await res.json().catch(() => ({}));
      setStatusMsg(body.error ?? 'Gagal menghapus data.');
    }
  };

  const handleQuickVerify = async (f: Facility) => {
    setStatusMsg(null);
    const res = await fetch(`/api/facilities/${f.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ statusVerifikasi: 'terverifikasi' }),
    });
    if (res.ok) {
      setStatusMsg(`${f.nama} ditandai sebagai Terverifikasi.`);
      onDataChanged();
    }
  };

  const handlePreviewImport = async () => {
    setImportBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/facilities/import/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ text: csvText }),
      });
      const data = await res.json();
      setPreviewRows(data.rows ?? []);
    } finally {
      setImportBusy(false);
    }
  };

  const handleCommitImport = async () => {
    setImportBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/facilities/import/commit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ text: csvText, skipDuplicates }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Impor gagal.');
      setStatusMsg(`Impor selesai: ${data.importedCount} fasilitas baru ditambahkan ke basis data.`);
      setPreviewRows([]);
      onDataChanged();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Impor gagal.');
    } finally {
      setImportBusy(false);
    }
  };

  const selectedBlueprint =
    BLUEPRINT_FILES.find((b) => b.id === selectedBlueprintId) ?? BLUEPRINT_FILES[0];

  const handleDownloadBlueprint = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyBlueprint = (id: string, content: string) => {
    navigator.clipboard?.writeText(content).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-[1280px] mx-auto px-4 lg:px-8 py-6 flex flex-col gap-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Panel Administrasi DLH</h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Masuk sebagai <strong className="text-slate-900">{username}</strong> ·{' '}
              {formatNumberId(summary.totalCatatan)} catatan ·{' '}
              {summary.anomalyCount} anomali wilayah · {summary.duplikatKoordinatCount} titik duplikat
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Tambah Fasilitas
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Keluar
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {([
            ['fasilitas', 'Data & Anomali'],
            ['impor', 'Impor CSV & Deteksi'],
            ['blueprint', 'Skrip PostGIS / QGIS / CI4'],
            ['audit', 'Log Audit'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-medium">
            {statusMsg}
          </div>
        )}

        {/* TAB 1: Data & Anomaly CRUD */}
        {activeTab === 'fasilitas' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama, kode, desa..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md w-56"
                  />
                </div>
                <select
                  value={jenisFilter}
                  onChange={(e) => setJenisFilter(e.target.value)}
                  aria-label="Filter jenis fasilitas"
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                >
                  <option value="ALL">Semua jenis ({facilities.length})</option>
                  <option value="TPS">TPS</option>
                  <option value="TPST">TPST</option>
                  <option value="TPS3R">TPS3R</option>
                  <option value="TPA">TPA</option>
                  <option value="BANK_SAMPAH">Bank Sampah</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer ml-2">
                  <input
                    type="checkbox"
                    checked={onlyAnomaly}
                    onChange={() => setOnlyAnomaly((v) => !v)}
                    className="accent-emerald-800"
                  />
                  Hanya anomali / format khusus / duplikat
                </label>
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Menampilkan {filtered.length} dari {facilities.length}
              </span>
            </div>

            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Kode</th>
                    <th className="py-2.5 px-3 font-medium">Nama Fasilitas</th>
                    <th className="py-2.5 px-3 font-medium">Jenis</th>
                    <th className="py-2.5 px-3 font-medium">Kecamatan / Desa</th>
                    <th className="py-2.5 px-3 font-medium">Koordinat (WGS 84)</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.slice(0, 120).map((f) => (
                    <tr key={f.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">{f.kode}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900">{f.nama}</div>
                        {f.catatanAnomali && (
                          <div className="text-[11px] text-amber-800 max-w-xs truncate" title={f.catatanAnomali}>
                            {f.catatanAnomali}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-700 whitespace-nowrap">{f.jenis}</td>
                      <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                        {f.kecamatanNama}
                        {f.desa ? ` / ${f.desa}` : ''}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {f.lat !== null && f.lng !== null ? (
                          <div>
                            <span className="text-slate-800">
                              {f.lat.toFixed(5)}, {f.lng.toFixed(5)}
                            </span>
                            <div className="font-sans text-[10px] text-slate-500">
                              {formatCoordLabel(f.formatKoordinat)}
                              {f.isDuplikatKoordinat ? ' · Duplikat' : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="font-sans text-slate-400">Belum berkoordinat</span>
                        )}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="text-slate-800">{f.statusOperasional}</div>
                        <div
                          className={`text-[10px] font-medium ${
                            f.statusVerifikasi === 'terverifikasi'
                              ? 'text-emerald-700'
                              : f.statusVerifikasi === 'anomali_wilayah'
                                ? 'text-amber-800'
                                : 'text-slate-500'
                          }`}
                        >
                          {VERIFICATION_LABEL[f.statusVerifikasi]}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {f.statusVerifikasi !== 'terverifikasi' && (
                            <button
                              type="button"
                              aria-label={`Verifikasi ${f.nama}`}
                              title="Tandai terverifikasi"
                              onClick={() => handleQuickVerify(f)}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Ubah ${f.nama}`}
                            onClick={() => {
                              setEditing(f);
                              setFormOpen(true);
                            }}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus ${f.nama}`}
                            onClick={() => handleDelete(f)}
                            className="p-1.5 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length > 120 && (
              <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
                Menampilkan 120 baris pertama. Gunakan kotak pencarian atau filter untuk mempersempit hasil.
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CSV Import & Anomaly Detection */}
        {activeTab === 'impor' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Impor CSV / Excel-Paste dengan Deteksi Duplikat &amp; Anomali Wilayah
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Kolom: <code className="font-mono bg-slate-100 px-1 rounded">nama,jenis,kecamatan,desa,koordinat,status</code>. Mendeteksi otomatis kolom Kecamatan/Desa terbalik (contoh: Sitiwinangun/Jamblang), kesalahan kecamatan (Karangreja/Kaliwedi), format spasi tanpa koma, dan DMS.
              </p>
            </div>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={7}
              aria-label="Data CSV untuk impor fasilitas"
              className="w-full p-3 font-mono text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={() => setSkipDuplicates((v) => !v)}
                  className="accent-emerald-800"
                />
                Lewati baris dengan koordinat atau nama duplikat saat impor
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={handlePreviewImport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Pratinjau &amp; Deteksi
                </button>
                <button
                  type="button"
                  disabled={importBusy || previewRows.length === 0}
                  onClick={handleCommitImport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Simpan Hasil Impor
                </button>
              </div>
            </div>

            {previewRows.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg mt-2">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-medium">Baris</th>
                      <th className="py-2 px-3 font-medium">Nama / Jenis</th>
                      <th className="py-2 px-3 font-medium">Wilayah (Asal &rarr; Koreksi)</th>
                      <th className="py-2 px-3 font-medium">Koordinat Parsed</th>
                      <th className="py-2 px-3 font-medium">Temuan Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((r) => (
                      <tr
                        key={r.rowNumber}
                        className={
                          r.isAnomalySwapped || r.isAnomalyWrongDistrict
                            ? 'bg-amber-50/60'
                            : r.isDuplicate
                              ? 'bg-slate-50'
                              : ''
                        }
                      >
                        <td className="py-2 px-3 font-mono text-slate-500">{r.rowNumber}</td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">{r.nama}</div>
                          <div className="text-[11px] text-slate-500">{r.jenis}</div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="text-slate-600 text-[11px]">
                            {r.kecamatanInput} / {r.desaInput}
                          </div>
                          <div className="font-medium text-emerald-800">
                            &rarr; {r.kecamatanResolved} / {r.desaResolved}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] tabular-nums">
                          {r.lat !== null && r.lng !== null
                            ? `${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}`
                            : '—'}
                          <div className="font-sans text-[10px] text-slate-500">
                            {formatCoordLabel(r.formatKoordinat)}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-700 max-w-sm">
                          {r.warnings.length > 0 ? r.warnings.join(' · ') : 'Siap diimpor'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PostGIS / QGIS / CodeIgniter 4 Blueprint Exporter */}
        {activeTab === 'blueprint' && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-1 h-fit">
              <div className="px-2 py-1 text-xs font-semibold text-slate-500">
                Artefak Implementasi Skripsi
              </div>
              {BLUEPRINT_FILES.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setSelectedBlueprintId(file.id)}
                  className={`text-left px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    selectedBlueprint.id === file.id
                      ? 'bg-emerald-50 text-emerald-900 font-medium border border-emerald-200'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>{file.title.split(' — ')[0]}</div>
                  <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                    {file.path}
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">{selectedBlueprint.title}</h2>
                  <p className="text-xs text-slate-600 mt-0.5">{selectedBlueprint.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyBlueprint(selectedBlueprint.id, selectedBlueprint.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    {copiedId === selectedBlueprint.id ? 'Tersalin' : 'Salin'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadBlueprint(
                        selectedBlueprint.content,
                        selectedBlueprint.path.split('/').pop() ?? 'blueprint.txt'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Unduh
                  </button>
                </div>
              </div>
              <pre className="p-4 bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-[520px] leading-relaxed">
                <code>{selectedBlueprint.content}</code>
              </pre>
            </div>
          </div>
        )}

        {/* TAB 4: Audit Logs */}
        {activeTab === 'audit' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Riwayat Perubahan &amp; Audit Sistem</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Waktu</th>
                    <th className="py-2.5 px-3 font-medium">Pengguna</th>
                    <th className="py-2.5 px-3 font-medium">Aksi</th>
                    <th className="py-2.5 px-3 font-medium">Target</th>
                    <th className="py-2.5 px-4 font-medium">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(l.timestamp).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-800">{l.actor}</td>
                      <td className="py-2 px-3 font-mono text-[11px] text-emerald-800">{l.action}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">{l.target}</td>
                      <td className="py-2 px-4 text-slate-600">{l.detail}</td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        Belum ada catatan audit.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <FacilityFormModal
        open={formOpen}
        editing={editing}
        districts={districts}
        authToken={authToken}
        onClose={() => setFormOpen(false)}
        onSaved={onDataChanged}
      />
    </div>
  );
}
