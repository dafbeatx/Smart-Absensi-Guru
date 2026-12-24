import React, { useState } from 'react';
import {
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Fingerprint,
  History,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { ProviderFactory } from '../../../providers/provider-factory';
import {
  formatIndonesianMonthLabel,
  type BiometricPointsGateResult,
} from '../../../utils/biometric-gate.utils';

export interface AccountPointAccumulationCardProps {
  userId?: string;
  token?: string;
  gate: BiometricPointsGateResult;
  onOpenBiometric?: () => void;
  onRedeemed?: () => void | Promise<void>;
}

export const AccountPointAccumulationCard: React.FC<AccountPointAccumulationCardProps> = ({
  userId,
  token,
  gate,
  onOpenBiometric,
  onRedeemed,
}) => {
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null);
  const [showMonthlyBreakdown, setShowMonthlyBreakdown] = useState(false);
  const [showRedemptionHistory, setShowRedemptionHistory] = useState(false);

  const activeMonthLabel = formatIndonesianMonthLabel(gate.currentMonthWib);

  const handleRedeem = async () => {
    if (!userId || isRedeeming || !gate.canRedeemFromAccumulation) return;
    setIsRedeeming(true);
    setRedeemError(null);
    setRedeemSuccess(null);

    try {
      const provider = ProviderFactory.getProvider();
      if (!provider.redeemBiometricPoints) {
        throw new Error('Layanan penukaran poin belum tersedia pada sesi ini.');
      }
      const res = await provider.redeemBiometricPoints(userId, token);
      if (res.alreadyUnlocked || res.redeemedPoints === 0) {
        setRedeemSuccess(`Akses Sidik Jari HP untuk bulan ${activeMonthLabel} sudah aktif.`);
      } else {
        setRedeemSuccess(
          `Berhasil menukar ${res.redeemedPoints} poin akumulasi. Sidik Jari HP kini aktif untuk bulan ${activeMonthLabel}.`
        );
      }
      if (onRedeemed) {
        await onRedeemed();
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menukar poin akumulasi. Periksa koneksi lalu coba lagi.';
      setRedeemError(msg);
    } finally {
      setIsRedeeming(false);
    }
  };

  return (
    <section
      aria-label="Akumulasi Poin Bulanan dan Penukaran Sidik Jari"
      className="p-4 rounded-2xl bg-white border border-[#D1E7DD] space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#0B291F] leading-snug">
              Akumulasi Poin Bulanan
            </h3>
            <p className="text-xs text-[#4A7364] leading-snug">
              Rekap poin pribadi lintas bulan untuk membuka akses Sidik Jari HP
            </p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 inline-flex items-center gap-1 whitespace-nowrap ${
            gate.isUnlocked
              ? 'bg-[#EBF9C5] text-[#0B291F] border-[#DEF022]'
              : 'bg-[#F4FBF7] text-[#4A7364] border-[#D1E7DD]'
          }`}
        >
          {gate.isUnlocked ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#0D5C46]" />
          ) : (
            <Lock className="w-3.5 h-3.5 shrink-0 text-[#0D5C46]" />
          )}
          <span>{gate.isUnlocked ? 'Sidik Jari Aktif' : 'Sidik Jari Terkunci'}</span>
        </span>
      </div>

      {/* Ringkasan Saldo & Bulan Aktif (2 kolom ringkas untuk angka pendek) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] space-y-1">
          <p className="text-xs font-medium text-[#4A7364]">Saldo Akumulasi Total</p>
          <p className="text-xl font-bold text-[#0B291F] tabular-nums leading-tight">
            {gate.accumulatedBalance}{' '}
            <span className="text-xs font-semibold text-[#4A7364]">Poin</span>
          </p>
          <p className="text-xs text-[#4A7364] tabular-nums">
            Total diperoleh {gate.totalEarnedAllTime}
            {gate.totalRedeemedAllTime > 0 ? ` · Ditukar ${gate.totalRedeemedAllTime}` : ''}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] space-y-1">
          <p className="text-xs font-medium text-[#4A7364] truncate">
            Bulan {activeMonthLabel}
          </p>
          <p className="text-xl font-bold text-[#0B291F] tabular-nums leading-tight">
            {gate.effectiveMonthlyPoints}{' '}
            <span className="text-xs font-semibold text-[#4A7364]">/ {gate.requiredPoints}</span>
          </p>
          <p className="text-xs text-[#4A7364] tabular-nums">
            {gate.monthlyRedeemedTopup > 0
              ? `Asli ${gate.currentPoints} + Tukar ${gate.monthlyRedeemedTopup}`
              : `${gate.progressPct}% dari target bulanan`}
          </p>
        </div>
      </div>

      {/* Bilah Progres Bulan Aktif */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-medium text-[#4A7364] tabular-nums">
          <span>Target Akses Sidik Jari ({activeMonthLabel})</span>
          <span>
            {gate.isUnlocked
              ? 'Terpenuhi'
              : `Kurang ${gate.remainingPoints} poin`}
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-[#EEF9F4] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#0D5C46] transition-all duration-300"
            style={{ width: `${gate.progressPct}%` }}
          />
        </div>
      </div>

      {/* Status Penukaran & Aksi */}
      {gate.isUnlocked ? (
        <div className="p-3.5 rounded-xl bg-[#EEF9F4] border border-[#D1E7DD] space-y-2.5">
          <p className="text-sm text-[#0B291F] leading-relaxed">
            {gate.monthlyRedeemedTopup > 0
              ? `Akses presensi Sidik Jari HP untuk bulan ${activeMonthLabel} aktif melalui penukaran ${gate.monthlyRedeemedTopup} poin akumulasi.`
              : `Perolehan poin bulan ${activeMonthLabel} sudah mencapai batas minimal ${gate.requiredPoints} poin. Sidik Jari HP dapat langsung digunakan tanpa pengurangan saldo akumulasi.`}
          </p>
          {onOpenBiometric && (
            <button
              type="button"
              onClick={onOpenBiometric}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Fingerprint className="w-4 h-4 text-[#DEF022] shrink-0" />
              <span>Gunakan Sidik Jari HP</span>
            </button>
          )}
        </div>
      ) : gate.canRedeemFromAccumulation ? (
        <div className="p-3.5 rounded-xl bg-[#F2FBC2] border border-[#DEF022] space-y-3">
          <p className="text-sm text-[#0B291F] leading-relaxed">
            Poin bulan {activeMonthLabel} baru{' '}
            <strong className="text-[#0B291F] tabular-nums">{gate.effectiveMonthlyPoints} poin</strong>{' '}
            (kurang{' '}
            <strong className="text-[#0B291F] tabular-nums">{gate.shortfallPoints} poin</strong>{' '}
            dari syarat {gate.requiredPoints}). Dengan saldo akumulasi{' '}
            <strong className="text-[#0B291F] tabular-nums">{gate.accumulatedBalance} poin</strong>,
            Anda cukup menukar kekurangannya saja untuk membuka Sidik Jari sepanjang bulan{' '}
            {activeMonthLabel}.
          </p>
          <button
            type="button"
            disabled={isRedeeming}
            onClick={handleRedeem}
            className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {isRedeeming ? (
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <ArrowRightLeft className="w-4 h-4 text-[#DEF022] shrink-0" />
            )}
            <span>
              {isRedeeming
                ? 'Memproses Penukaran...'
                : `Tukar -${gate.shortfallPoints} Poin untuk Buka Sidik Jari`}
            </span>
          </button>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] space-y-1.5">
          <p className="text-sm text-[#0B291F] leading-relaxed">
            Saldo akumulasi saat ini{' '}
            <strong className="text-[#0B291F] tabular-nums">{gate.accumulatedBalance} poin</strong>{' '}
            (minimal total{' '}
            <strong className="text-[#0B291F] tabular-nums">{gate.requiredPoints} poin</strong>{' '}
            untuk penukaran bulan ini). Lakukan presensi Scan QR di sekolah atau aktivitas harian
            untuk menambah {gate.remainingPoints} poin lagi.
          </p>
        </div>
      )}

      {redeemError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 leading-relaxed"
        >
          {redeemError}
        </div>
      )}

      {redeemSuccess && (
        <div
          role="status"
          className="p-3 rounded-xl bg-[#EEF9F4] border border-[#D1E7DD] text-xs font-medium text-[#0D5C46] leading-relaxed"
        >
          {redeemSuccess}
        </div>
      )}

      {/* Rincian Akumulasi Per Bulan (Collapsible) */}
      <div className="border-t border-[#E6F2EC] pt-2">
        <button
          type="button"
          onClick={() => setShowMonthlyBreakdown((prev) => !prev)}
          aria-expanded={showMonthlyBreakdown}
          className="w-full min-h-11 flex items-center justify-between gap-2 text-left text-sm font-semibold text-[#0B291F] hover:text-[#0D5C46] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#0D5C46] shrink-0" />
            <span>Rincian Per Bulan ({gate.monthlyBreakdown.length})</span>
          </span>
          {showMonthlyBreakdown ? (
            <ChevronUp className="w-4 h-4 text-[#4A7364] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#4A7364] shrink-0" />
          )}
        </button>

        {showMonthlyBreakdown && (
          <div className="mt-2 divide-y divide-[#E6F2EC] border-t border-[#E6F2EC]">
            {gate.monthlyBreakdown.length === 0 ? (
              <p className="py-3 text-xs text-[#4A7364]">
                Belum ada catatan perolehan poin per bulan.
              </p>
            ) : (
              gate.monthlyBreakdown.map((item) => (
                <div
                  key={item.month}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B291F]">
                      {item.label || formatIndonesianMonthLabel(item.month)}
                    </p>
                    <p className="text-xs text-[#4A7364] tabular-nums">
                      Masuk +{item.earnedPoints}
                      {item.penaltyPoints < 0 ? ` · Potongan ${item.penaltyPoints}` : ''}
                      {item.redeemedForMonth > 0 ? ` · Tukar Sidik Jari -${item.redeemedForMonth}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-bold tabular-nums shrink-0 ${
                      item.netPoints >= 0 ? 'text-[#0D5C46]' : 'text-rose-700'
                    }`}
                  >
                    {item.netPoints >= 0 ? `+${item.netPoints}` : item.netPoints} poin
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Riwayat Penukaran Poin Sidik Jari (Collapsible) */}
      <div className="border-t border-[#E6F2EC] pt-2">
        <button
          type="button"
          onClick={() => setShowRedemptionHistory((prev) => !prev)}
          aria-expanded={showRedemptionHistory}
          className="w-full min-h-11 flex items-center justify-between gap-2 text-left text-sm font-semibold text-[#0B291F] hover:text-[#0D5C46] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <History className="w-4 h-4 text-[#0D5C46] shrink-0" />
            <span>Riwayat Penukaran Sidik Jari ({gate.redemptionHistory.length})</span>
          </span>
          {showRedemptionHistory ? (
            <ChevronUp className="w-4 h-4 text-[#4A7364] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#4A7364] shrink-0" />
          )}
        </button>

        {showRedemptionHistory && (
          <div className="mt-2 divide-y divide-[#E6F2EC] border-t border-[#E6F2EC]">
            {gate.redemptionHistory.length === 0 ? (
              <p className="py-3 text-xs text-[#4A7364]">
                Belum ada riwayat penukaran poin akumulasi untuk membuka Sidik Jari.
              </p>
            ) : (
              gate.redemptionHistory.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B291F]">
                      Bulan {item.monthLabel || formatIndonesianMonthLabel(item.monthTarget)}
                    </p>
                    <p className="text-xs text-[#4A7364] tabular-nums">
                      Ditukar pada {item.date}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#0D5C46] tabular-nums shrink-0">
                    -{item.pointsSpent} poin
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
};
