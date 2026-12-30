import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { ArrowUpDown, Download, FileText, Search } from 'lucide-react';
import type { DistrictSummaryRow, SummaryStats } from '../types';
import { formatNumberId } from '../utils/kdeRaster';

Chart.register(
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

interface RekapViewProps {
  districtSummaries: DistrictSummaryRow[];
  summary: SummaryStats;
}

type SortKey = 'nama' | 'tps' | 'tpst' | 'tps3r' | 'tpa' | 'bankSampah' | 'total';

export function RekapView({ districtSummaries, summary }: RekapViewProps) {
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bankCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barChartRef = useRef<Chart | null>(null);
  const bankChartRef = useRef<Chart | null>(null);

  const [search, setSearch] = useState('');
  const [coverageFilter, setCoverageFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortAsc, setSortAsc] = useState(false);

  const sortedFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = districtSummaries.filter((r) => {
      if (q && !r.nama.toLowerCase().includes(q)) return false;
      if (coverageFilter !== 'ALL' && r.tpaCoverageStatus !== coverageFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortAsc ? av.localeCompare(bv, 'id') : bv.localeCompare(av, 'id');
      }
      return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
  }, [districtSummaries, search, coverageFilter, sortKey, sortAsc]);

  // Render Chart.js stacked bar chart for top 15 kecamatan
  useEffect(() => {
    if (!barCanvasRef.current) return;
    if (barChartRef.current) barChartRef.current.destroy();

    const top15 = [...districtSummaries].sort((a, b) => b.total - a.total).slice(0, 15);
    barChartRef.current = new Chart(barCanvasRef.current, {
      type: 'bar',
      data: {
        labels: top15.map((d) => d.nama),
        datasets: [
          { label: 'TPS', data: top15.map((d) => d.tps), backgroundColor: '#2563EB' },
          { label: 'TPST', data: top15.map((d) => d.tpst), backgroundColor: '#7C3AED' },
          { label: 'TPS3R', data: top15.map((d) => d.tps3r), backgroundColor: '#0F766E' },
          { label: 'TPA', data: top15.map((d) => d.tpa), backgroundColor: '#DC2626' },
          { label: 'Bank Sampah', data: top15.map((d) => d.bankSampah), backgroundColor: '#D97706' },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Plus Jakarta Sans', size: 11 } } },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: { font: { family: 'Plus Jakarta Sans', size: 11 }, maxRotation: 40, minRotation: 0 },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { precision: 0, font: { family: 'IBM Plex Mono', size: 11 } },
          },
        },
      },
    });
    return () => {
      barChartRef.current?.destroy();
    };
  }, [districtSummaries]);

  // Render Chart.js doughnut for Bank Sampah status
  useEffect(() => {
    if (!bankCanvasRef.current) return;
    if (bankChartRef.current) bankChartRef.current.destroy();

    bankChartRef.current = new Chart(bankCanvasRef.current, {
      type: 'doughnut',
      data: {
        labels: ['Aktif', 'Vakum', 'Nonaktif'],
        datasets: [
          {
            data: [
              summary.bankSampahStatus.aktif,
              summary.bankSampahStatus.vakum,
              summary.bankSampahStatus.nonaktif,
            ],
            backgroundColor: ['#15803D', '#D97706', '#64748B'],
            borderWidth: 2,
            borderColor: '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Plus Jakarta Sans', size: 12 } } },
        },
      },
    });
    return () => {
      bankChartRef.current?.destroy();
    };
  }, [summary]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === 'nama');
    }
  };

  const totals = useMemo(
    () =>
      districtSummaries.reduce(
        (acc, r) => ({
          tps: acc.tps + r.tps,
          tpst: acc.tpst + r.tpst,
          tps3r: acc.tps3r + r.tps3r,
          tpa: acc.tpa + r.tpa,
          bankSampah: acc.bankSampah + r.bankSampah,
          total: acc.total + r.total,
        }),
        { tps: 0, tpst: 0, tps3r: 0, tpa: 0, bankSampah: 0, total: 0 }
      ),
    [districtSummaries]
  );

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-[1280px] mx-auto px-4 lg:px-8 py-6 flex flex-col gap-6">
        {/* Heading + Export Actions */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-semibold text-slate-900">
              Rekapitulasi Fasilitas per Kecamatan
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Data 40 kecamatan Kabupaten Cirebon mengacu pada Lampiran 2 &amp; Lampiran 4 proposal penelitian. Sitiwinangun dihitung di Jamblang dan Karangreja di Suranenggala.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/assets/aistudio/Proposal_Judul_Skripsi_Aldo_7298be28.pdf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              PDF Proposal
            </a>
            <a
              href="/api/export/csv"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Unduh CSV
            </a>
          </div>
        </div>

        {/* Summary KPI Strip (unboxed, hairline divider grid) */}
        <div className="grid grid-cols-2 md:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {([
            ['TPS', summary.byJenis.TPS.total, `${summary.byJenis.TPS.berkoordinat} berkoordinat · ${summary.byJenis.TPS.belum} belum`],
            ['TPST / Pengolahan', summary.byJenis.TPST.total, `${summary.byJenis.TPST.berkoordinat} berkoordinat`],
            ['TPS3R', summary.byJenis.TPS3R.total, `${summary.tps3rStatus.aktif} Aktif · ${summary.tps3rStatus.tidakAktif} Tidak Aktif`],
            ['TPA', summary.byJenis.TPA.total, 'Gunung Santri · Kubangdeleg'],
            ['Bank Sampah', summary.byJenis.BANK_SAMPAH.total, `${formatNumberId(summary.bankSampahStatus.totalKgBulan, 2)} kg/bulan`],
          ] as const).map(([label, value, note]) => (
            <div key={label} className="p-4 flex flex-col gap-1">
              <span className="text-xs text-slate-500">{label}</span>
              <span className="text-2xl font-semibold font-mono text-slate-900 tabular-nums">
                {formatNumberId(value)}
              </span>
              <span className="text-[11px] text-slate-500">{note}</span>
            </div>
          ))}
        </div>

        {/* Chart.js Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                15 Kecamatan dengan Jumlah Catatan Terbanyak
              </h2>
              <p className="text-xs text-slate-500">Komposisi TPS, TPST, TPS3R, TPA, dan Bank Sampah</p>
            </div>
            <div className="relative h-[280px]">
              <canvas ref={barCanvasRef} />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Status Operasional Bank Sampah</h2>
              <p className="text-xs text-slate-500">
                {summary.byJenis.BANK_SAMPAH.total} unit · 0 berkoordinat · {summary.bankSampahStatus.tanpaKecamatan} tanpa kec. eksplisit
              </p>
            </div>
            <div className="relative h-[280px]">
              <canvas ref={bankCanvasRef} />
            </div>
          </div>
        </div>

        {/* 40-Kecamatan Data Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Tabel Rekapitulasi 40 Kecamatan
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kecamatan..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                />
              </div>
              <select
                value={coverageFilter}
                onChange={(e) => setCoverageFilter(e.target.value)}
                aria-label="Filter wilayah layanan TPA"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
              >
                <option value="ALL">Semua wilayah TPA</option>
                <option value="Barat">Barat (Gunung Santri)</option>
                <option value="Timur">Timur (Kubangdeleg)</option>
                <option value="Keduanya">Tercatat di Keduanya</option>
                <option value="Belum Tercatat">Belum Tercatat</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium w-10">No</th>
                  {([
                    ['nama', 'Kecamatan', 'text-left'],
                    ['tps', 'TPS', 'text-right'],
                    ['tpst', 'TPST', 'text-right'],
                    ['tps3r', 'TPS3R', 'text-right'],
                    ['tpa', 'TPA', 'text-right'],
                    ['bankSampah', 'Bank Sampah', 'text-right'],
                    ['total', 'Total', 'text-right'],
                  ] as const).map(([key, label, align]) => (
                    <th key={key} className={`py-2.5 px-3 font-medium ${align}`}>
                      <button
                        type="button"
                        onClick={() => handleSort(key)}
                        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                      >
                        {label}
                        <ArrowUpDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                  ))}
                  <th className="py-2.5 px-4 font-medium">Layanan TPA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedFiltered.map((r, i) => (
                  <tr key={r.districtId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 text-slate-400 font-mono tabular-nums">{i + 1}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{r.nama}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{r.tps}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{r.tpst}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{r.tps3r}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{r.tpa}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{r.bankSampah}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {r.total}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {r.tpaCoverageStatus === 'Keduanya' ? (
                        <span className="text-amber-800 font-medium">Keduanya (overlap)</span>
                      ) : r.tpaCoverageStatus === 'Belum Tercatat' ? (
                        <span className="text-red-700 font-medium">Belum tercatat</span>
                      ) : (
                        <span>{r.tpaCoverageStatus}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                <tr>
                  <td className="py-2.5 px-4" colSpan={2}>
                    Jumlah Seluruh Kabupaten Cirebon (40 kecamatan)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.tps}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.tpst}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.tps3r}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.tpa}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.bankSampah}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.total}</td>
                  <td className="py-2.5 px-4 text-[11px] font-normal text-slate-500">
                    Unit di area TPA tidak dihitung ganda
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
