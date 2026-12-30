import { useCallback, useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type {
  District,
  DistrictSummaryRow,
  Facility,
  SummaryStats,
  TpaProfile,
} from './types';
import type { PolygonWithHoles } from './lib/spatialAnalysis';
import { PublicMapView } from './components/PublicMapView';
import { AnalysisView } from './components/AnalysisView';
import { RekapView } from './components/RekapView';
import { TpaProfileView } from './components/TpaProfileView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { AdminAuthModal } from './components/AdminAuthModal';

type AppRoute = 'peta' | 'analisis' | 'rekap' | 'tpa' | 'admin';

interface BootstrapResponse {
  districts: District[];
  districtSummaries: DistrictSummaryRow[];
  tpaProfiles: TpaProfile[];
  boundary: PolygonWithHoles;
  summary: SummaryStats;
  facilities: Facility[];
}

const NAV_ITEMS: Array<{ id: Exclude<AppRoute, 'admin'>; label: string }> = [
  { id: 'peta', label: 'Peta' },
  { id: 'analisis', label: 'Analisis' },
  { id: 'rekap', label: 'Rekapitulasi' },
  { id: 'tpa', label: 'Profil TPA' },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('peta');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Admin auth state strictly held in React memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('admin_dlh');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) throw new Error('Gagal memuat data WebGIS dari server.');
      const json = (await res.json()) as BootstrapResponse;
      setData(json);
      setError(null);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const handleOpenAdmin = () => {
    setMobileMenuOpen(false);
    if (authToken) {
      setRoute('admin');
    } else {
      setAuthModalOpen(true);
    }
  };

  const handleAuthenticated = (token: string, user: string) => {
    setAuthToken(token);
    setUsername(user);
    setRoute('admin');
  };

  const handleLogout = async () => {
    if (authToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setRoute('peta');
  };

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 overflow-hidden">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-8 z-[600]">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => handleNavigate('peta')}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer hover:text-emerald-900 transition-colors"
        >
          WebGIS DLH Cirebon
        </button>

        {/* Zone 2: 4 clean single-line text nav links */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-900 border-emerald-800'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenAdmin}
            className="hidden sm:inline-flex items-center justify-center px-4 py-1.5 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {authToken ? 'Panel Admin' : 'Masuk Admin'}
          </button>
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <nav
          aria-label="Navigasi seluler"
          className="md:hidden bg-white border-b border-slate-200 px-4 py-3 flex flex-col gap-1 z-[590] shadow-sm"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`text-left px-3 py-2.5 rounded-md text-sm font-medium ${
                route === item.id
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleOpenAdmin}
            className="mt-1 px-3 py-2.5 rounded-md text-sm font-medium text-white bg-emerald-800 text-center"
          >
            {authToken ? 'Panel Admin' : 'Masuk Admin'}
          </button>
        </nav>
      )}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {loading ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-600">
            Memuat data spasial Kabupaten Cirebon...
          </div>
        ) : error || !data ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3 text-center">
            <p className="text-sm text-red-700">{error ?? 'Data tidak tersedia.'}</p>
            <button
              type="button"
              onClick={loadBootstrap}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : (
          <>
            {route === 'peta' && (
              <PublicMapView
                facilities={data.facilities}
                districts={data.districts}
                tpaProfiles={data.tpaProfiles}
                boundary={data.boundary}
                summary={data.summary}
                onJumpToAnalysis={() => setRoute('analisis')}
              />
            )}
            {route === 'analisis' && (
              <AnalysisView
                facilities={data.facilities}
                boundary={data.boundary}
                refreshTrigger={refreshTick}
              />
            )}
            {route === 'rekap' && (
              <RekapView
                districtSummaries={data.districtSummaries}
                summary={data.summary}
              />
            )}
            {route === 'tpa' && (
              <TpaProfileView
                tpaProfiles={data.tpaProfiles}
                districts={data.districts}
                authToken={authToken}
                onCoverageUpdated={(tpaProfiles, districts) => {
                  setData((prev) => (prev ? { ...prev, tpaProfiles, districts } : prev));
                  loadBootstrap();
                }}
              />
            )}
            {route === 'admin' && authToken && (
              <AdminConsoleView
                facilities={data.facilities}
                districts={data.districts}
                summary={data.summary}
                authToken={authToken}
                username={username}
                onDataChanged={loadBootstrap}
                onLogout={handleLogout}
              />
            )}
          </>
        )}
      </main>

      <AdminAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
