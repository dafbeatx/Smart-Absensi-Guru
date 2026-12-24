import React, { useEffect, useState, useCallback } from 'react';
import { Check, Copy, KeyRound, RefreshCw, ShieldOff } from 'lucide-react';
import { AttendanceRepository } from '../../../repositories/AttendanceRepository';
import { ProviderFactory } from '../../../providers/provider-factory';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import type { SchoolAttendanceCodeInfo, SchoolAttendanceSessionType } from '../../../types/database.types';

const SESSION_TYPE_OPTIONS: Array<{ value: SchoolAttendanceSessionType; label: string }> = [
  { value: 'DAILY', label: 'Seharian (s.d. 23.59 WIB)' },
  { value: 'MORNING', label: 'Sesi Masuk Pagi (s.d. 11.59 WIB)' },
  { value: 'CHECKOUT', label: 'Sesi Pulang Sekolah' },
];

function formatWibTime(iso?: string): string {
  if (!iso) return '-';
  try {
    return (
      new Date(iso).toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB'
    );
  } catch {
    return '-';
  }
}

export const SchoolCodeManagerCard: React.FC = () => {
  const { token } = useAuthStore();
  const { showToast } = useToastStore();

  const [activeCode, setActiveCode] = useState<SchoolAttendanceCodeInfo | null>(null);
  const [sessionType, setSessionType] = useState<SchoolAttendanceSessionType>('DAILY');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      if (forceRefresh) {
        ProviderFactory.getProvider().invalidateSchoolCodeCache?.();
      }
      const res = await AttendanceRepository.getSchoolAttendanceCodeStatus(token || undefined);
      setActiveCode(res.activeCode);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat kode presensi sekolah.');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadStatus(false);
  }, [loadStatus]);

  const handleIssueOrRotate = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const issued = await AttendanceRepository.issueSchoolAttendanceCode(
        { session_type: sessionType },
        token || undefined
      );
      setActiveCode(issued);
      showToast(
        'success',
        'Kode Presensi Diterbitkan',
        `Kode aktif baru: ${issued.code || '-'} siap digunakan guru yang terkendala perangkat.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menerbitkan kode presensi.';
      setErrorMsg(msg);
      showToast('error', 'Gagal Menerbitkan Kode', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (!activeCode) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await AttendanceRepository.revokeSchoolAttendanceCode(activeCode.id, token || undefined);
      setActiveCode(null);
      showToast('success', 'Kode Dicabut', 'Kode presensi sekolah hari ini telah dinonaktifkan.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mencabut kode presensi.';
      setErrorMsg(msg);
      showToast('error', 'Gagal Mencabut Kode', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!activeCode?.code) return;
    try {
      await navigator.clipboard.writeText(activeCode.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('info', 'Salin Manual', `Kode aktif saat ini: ${activeCode.code}`);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5 text-left">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#0D5C46] shrink-0" />
            <span>Kode Presensi Dinamis Sekolah</span>
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Cadangan resmi bagi guru yang kamera QR, sidik jari, atau sinyal GPS dalam ruangnya terkendala.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadStatus(true)}
          disabled={isLoading || isSubmitting}
          className="min-h-11 min-w-11 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
          title="Muat ulang status kode"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {activeCode?.code ? (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-emerald-900 block">Kode Aktif Saat Ini</span>
              <span className="text-2xl font-mono font-extrabold tracking-[0.22em] text-[#0D5C46] tabular-nums">
                {activeCode.code}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-11 px-3.5 rounded-xl bg-white border border-emerald-300 text-xs font-bold text-[#0D5C46] hover:bg-emerald-100 flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
            </button>
          </div>
          <p className="text-xs text-slate-700">
            Sesi: <strong>{SESSION_TYPE_OPTIONS.find((o) => o.value === activeCode.session_type)?.label || activeCode.session_type}</strong>
            {' · '}Berlaku s.d. <strong>{formatWibTime(activeCode.expires_at)}</strong>
          </p>
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          Belum ada Kode Presensi Dinamis aktif untuk hari ini. Terbitkan kode baru bila ada guru yang membutuhkan jalur cadangan resmi.
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <select
          value={sessionType}
          onChange={(e) => setSessionType(e.target.value as SchoolAttendanceSessionType)}
          aria-label="Masa berlaku kode presensi"
          className="flex-1 min-h-11 px-3 py-2 bg-white border border-slate-300 rounded-xl text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
        >
          {SESSION_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleIssueOrRotate}
            className="flex-1 sm:flex-none min-h-11 px-4 py-2 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isSubmitting ? 'Memproses...' : activeCode ? 'Rotasi Kode Baru' : 'Terbitkan Kode'}
          </button>

          {activeCode && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleRevoke}
              className="min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldOff className="w-4 h-4 shrink-0" />
              <span>Cabut</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
