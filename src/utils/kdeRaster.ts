import type { FacilityType, KdeResult } from '../types';

export const FACILITY_META: Record<
  FacilityType,
  { label: string; shortLabel: string; color: string; stroke: string; mainAnalysis: boolean }
> = {
  TPS: {
    label: 'Tempat Penampungan Sementara',
    shortLabel: 'TPS',
    color: '#2563EB',
    stroke: '#1E40AF',
    mainAnalysis: true,
  },
  TPST: {
    label: 'Tempat Pengolahan Sampah Terpadu',
    shortLabel: 'TPST',
    color: '#7C3AED',
    stroke: '#5B21B6',
    mainAnalysis: true,
  },
  TPS3R: {
    label: 'TPS Reduce Reuse Recycle',
    shortLabel: 'TPS3R',
    color: '#0F766E',
    stroke: '#115E59',
    mainAnalysis: true,
  },
  TPA: {
    label: 'Tempat Pemrosesan Akhir',
    shortLabel: 'TPA',
    color: '#DC2626',
    stroke: '#991B1B',
    mainAnalysis: false,
  },
  BANK_SAMPAH: {
    label: 'Bank Sampah',
    shortLabel: 'Bank Sampah',
    color: '#D97706',
    stroke: '#92400E',
    mainAnalysis: false,
  },
};

export const VERIFICATION_LABEL: Record<string, string> = {
  terverifikasi: 'Terverifikasi',
  belum_terverifikasi: 'Belum terverifikasi',
  anomali_wilayah: 'Anomali wilayah',
};

/**
 * Render server-computed Quartic KDE metric grid into a transparent RGBA PNG data URL
 * using 3-class Jenks Natural Breaks (Rendah / Sedang / Tinggi).
 * This renders a true spatial density raster layer (NOT a browser pixel heatmap).
 */
export function renderKdeToDataUrl(kde: KdeResult, opacity = 0.78): string {
  if (typeof document === 'undefined') return '';
  const { cols, rows, breaks } = kde.meta;
  const [bLow, bMed] = breaks;
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(cols, rows);
  const data = img.data;
  const alphaVal = Math.round(Math.max(0, Math.min(1, opacity)) * 255);

  for (let i = 0; i < kde.values.length; i++) {
    const v = kde.values[i];
    if (v <= 0) continue;
    const p = i * 4;
    if (v <= bLow) {
      // Rendah — soft pale amber-yellow
      data[p] = 253;
      data[p + 1] = 224;
      data[p + 2] = 71;
      data[p + 3] = Math.round(alphaVal * 0.62);
    } else if (v <= bMed) {
      // Sedang — warm orange
      data[p] = 249;
      data[p + 1] = 115;
      data[p + 2] = 22;
      data[p + 3] = Math.round(alphaVal * 0.82);
    } else {
      // Tinggi — crimson hotspot
      data[p] = 220;
      data[p + 1] = 38;
      data[p + 2] = 38;
      data[p + 3] = Math.round(alphaVal * 0.96);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export function formatNumberId(value: number, fractionDigits = 0): string {
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
