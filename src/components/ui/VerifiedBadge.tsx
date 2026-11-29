import React from 'react';
import type { RoleCode } from '../../types/database.types';

/**
 * VerifiedBadge — lencana verifikasi akun profesional.
 *
 * Desain: centang solid dalam lingkaran berwarna, terinspirasi badge verified
 * platform profesional (bukan generik AI-slop).
 *
 * Tiap role punya warna & label tooltip sendiri agar informatif.
 */

interface VerifiedBadgeProps {
  role: RoleCode;
  /** Ukuran ikon. Default: 'sm' (16px) */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Tampilkan label teks di samping ikon (opsional) */
  showLabel?: boolean;
  className?: string;
}

const ROLE_CONFIG: Record<
  RoleCode,
  { label: string; tooltip: string; bg: string; check: string; ring: string }
> = {
  KEPSEK: {
    label: 'Kepala Sekolah',
    tooltip: 'Kepala Sekolah — Akun Terverifikasi',
    bg: '#1D4ED8',      // biru tua — otoritas tertinggi
    check: '#FFFFFF',
    ring: 'rgba(29,78,216,0.25)',
  },
  ADMIN: {
    label: 'Admin',
    tooltip: 'Administrator Sekolah — Akun Terverifikasi',
    bg: '#7C3AED',      // ungu — peran sistem
    check: '#FFFFFF',
    ring: 'rgba(124,58,237,0.25)',
  },
  OPERATOR: {
    label: 'Operator',
    tooltip: 'Operator Sekolah — Akun Terverifikasi',
    bg: '#0891B2',      // cyan teal — teknisi
    check: '#FFFFFF',
    ring: 'rgba(8,145,178,0.25)',
  },
  GURU: {
    label: 'Guru',
    tooltip: 'Guru — Akun Tenaga Pendidik Terverifikasi',
    bg: '#059669',      // hijau — hijau brand sekolah
    check: '#FFFFFF',
    ring: 'rgba(5,150,105,0.25)',
  },
};

const SIZE: Record<
  NonNullable<VerifiedBadgeProps['size']>,
  { outer: number; inner: number; stroke: number; fontSize: string }
> = {
  xs: { outer: 14, inner: 9,  stroke: 1.5, fontSize: 'text-[10px]' },
  sm: { outer: 17, inner: 11, stroke: 1.8, fontSize: 'text-[11px]' },
  md: { outer: 21, inner: 13, stroke: 2.2, fontSize: 'text-xs'     },
  lg: { outer: 26, inner: 16, stroke: 2.6, fontSize: 'text-sm'     },
};

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  role,
  size = 'sm',
  showLabel = false,
  className = '',
}) => {
  const cfg = ROLE_CONFIG[role] ?? ROLE_CONFIG.GURU;
  const dim = SIZE[size];

  /* SVG checkmark yang proporsional di dalam lingkaran */
  const r = dim.outer / 2;
  const viewBox = `0 0 ${dim.outer} ${dim.outer}`;

  /* titik-titik centang — skala relative terhadap ukuran */
  const s = dim.outer;
  const ck = {
    x1: s * 0.22, y1: s * 0.52,
    x2: s * 0.42, y2: s * 0.70,
    x3: s * 0.78, y3: s * 0.32,
  };

  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      title={cfg.tooltip}
      aria-label={cfg.tooltip}
    >
      <svg
        width={dim.outer}
        height={dim.outer}
        viewBox={viewBox}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        {/* shadow ring luar — memberikan kesan "dicetak" */}
        <circle
          cx={r}
          cy={r}
          r={r - 0.5}
          fill={cfg.ring}
        />
        {/* lingkaran utama */}
        <circle
          cx={r}
          cy={r}
          r={r - 1.5}
          fill={cfg.bg}
        />
        {/* centang */}
        <polyline
          points={`${ck.x1},${ck.y1} ${ck.x2},${ck.y2} ${ck.x3},${ck.y3}`}
          stroke={cfg.check}
          strokeWidth={dim.stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>

      {showLabel && (
        <span
          className={`font-semibold leading-none ${dim.fontSize}`}
          style={{ color: cfg.bg }}
        >
          {cfg.label}
        </span>
      )}
    </span>
  );
};
