import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  ChevronRight,
  Compass,
  Download,
  Fingerprint,
  History,
  Info,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  MessageSquareHeart,
  Moon,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
} from 'lucide-react';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';
import { SagaRoleSwitchIcon } from '../../../components/ui/SagaServiceIcons';
import { APP_VERSION_CONFIG } from '../../../config/version.config';
import { useThemeStore } from '../../../store/useThemeStore';
import { resolveDeviceBindingDisplay } from '../../../utils/device.utils';
import type { BiometricPointsGateResult } from '../../../utils/biometric-gate.utils';
import type {
  DeviceBindingCheckResult,
  TeacherAppreciationScore,
  UserProfile,
} from '../../../types/database.types';

export type AccountSubLayer = 'MAIN' | 'POINTS' | 'SECURITY' | 'SETTINGS' | 'INFO';

export interface GuruAccountTabViewProps {
  user: UserProfile;
  institutionName: string;
  committeeInfo?: {
    isCommittee: boolean;
    roleLabel: string;
  } | null;
  isExamPeriodActive?: boolean;
  isDualRoleUser?: boolean;
  onSwitchRoleMode?: () => void;
  deviceBindingStatus: DeviceBindingCheckResult;
  deviceUUID?: string | null;
  biometricGate: BiometricPointsGateResult;
  isBioEnrolled: boolean;
  totalPoints: number;
  appreciationScore: TeacherAppreciationScore;
  accountPointSection: React.ReactNode;
  voiceSettingsSection: React.ReactNode;
  activeSubLayer?: AccountSubLayer;
  onChangeSubLayer?: (layer: AccountSubLayer) => void;
  onCheckDeviceStatus: () => void;
  onOpenBiometricModal: () => void;
  onOpenChangePin: () => void;
  onOpenNotificationPreferences: () => void;
  onOpenCustomizeQuickIcons?: () => void;
  onOpenAppInstall: () => void;
  onOpenEducation: (tab: 'QR' | 'BIOMETRIC' | 'POINTS' | 'SECURITY') => void;
  onOpenTerms: () => void;
  onOpenSurveyAnalytics: () => void;
  onOpenAbout: () => void;
  onOpenPointHistory: () => void;
  onOpenDisciplineBadge: () => void;
  onLogout: () => void;
}

const SUB_LAYER_TITLES: Record<Exclude<AccountSubLayer, 'MAIN'>, string> = {
  POINTS: 'Poin & Lencana Disiplin',
  SECURITY: 'Keamanan & Perangkat',
  SETTINGS: 'Pengaturan',
  INFO: 'Bantuan & Informasi',
};

export const GuruAccountTabView: React.FC<GuruAccountTabViewProps> = ({
  user,
  institutionName,
  committeeInfo,
  isExamPeriodActive = false,
  isDualRoleUser = false,
  onSwitchRoleMode,
  deviceBindingStatus,
  deviceUUID,
  biometricGate,
  isBioEnrolled,
  totalPoints,
  appreciationScore,
  accountPointSection,
  voiceSettingsSection,
  activeSubLayer,
  onChangeSubLayer,
  onCheckDeviceStatus,
  onOpenBiometricModal,
  onOpenChangePin,
  onOpenNotificationPreferences,
  onOpenCustomizeQuickIcons,
  onOpenAppInstall,
  onOpenEducation,
  onOpenTerms,
  onOpenSurveyAnalytics,
  onOpenAbout,
  onOpenPointHistory,
  onOpenDisciplineBadge,
  onLogout,
}) => {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [internalLayer, setInternalLayer] = useState<AccountSubLayer>('MAIN');
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const isDark = theme === 'dark';

  const currentLayer = activeSubLayer ?? internalLayer;

  const switchLayer = (nextLayer: AccountSubLayer) => {
    if (onChangeSubLayer) {
      onChangeSubLayer(nextLayer);
    } else {
      setInternalLayer(nextLayer);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    setAvatarFailed(false);
  }, [user.avatar_url]);

  const initial = user.full_name ? user.full_name.trim().charAt(0).toUpperCase() : 'G';
  const deviceDisplay = resolveDeviceBindingDisplay(deviceBindingStatus, deviceUUID);
  const displayNpp = user.nip && !user.nip.startsWith('NIP_') ? user.nip : '-';
  const unlockedBadgesCount = appreciationScore.badges.filter((b) => b.isUnlocked).length;
  const totalBadgesCount = appreciationScore.badges.length;

  const biometricStatusShort = !biometricGate.isUnlocked
    ? `Terkunci (${biometricGate.currentPoints}/${biometricGate.requiredPoints})`
    : isBioEnrolled
    ? 'Aktif'
    : 'Siap Daftar';

  const renderSubLayerHeader = (title: string) => (
    <div className="sticky top-2 z-20 bg-white border border-[#D1E7DD] rounded-2xl px-3 py-2 shadow-xs flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => switchLayer('MAIN')}
        className="min-h-10 px-2.5 -ml-1 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D5C46] hover:bg-[#F4FBF7] active:scale-[0.98] transition-colors cursor-pointer shrink-0"
      >
        <ArrowLeft className="w-4 h-4 shrink-0" />
        <span>Akun</span>
      </button>
      <h2 className="text-sm font-bold text-[#0B291F] truncate">{title}</h2>
      <div className="w-12 shrink-0" aria-hidden="true" />
    </div>
  );

  // ── LAYER 2: POIN & LENCANA DISIPLIN ────────────────────────────────────────
  if (currentLayer === 'POINTS') {
    return (
      <section aria-label="Poin dan Lencana Disiplin" className="space-y-4 pb-28 md:pb-10">
        {renderSubLayerHeader(SUB_LAYER_TITLES.POINTS)}

        {accountPointSection}

        <button
          type="button"
          onClick={onOpenPointHistory}
          className="w-full min-h-12 px-4 py-3 rounded-2xl bg-white hover:bg-[#F4FBF7] border border-[#D1E7DD] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                Riwayat Pendapatan Poin
              </p>
              <p className="text-xs text-[#4A7364] leading-snug">
                Buku catatan poin bulan berjalan dan akumulasi
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
        </button>

        <div className="bg-white border border-[#D1E7DD] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E6F2EC]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Lencana Penghargaan &amp; Disiplin
                </h3>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Evaluasi ketertiban presensi bulanan
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#DEF022] text-[#0B291F] text-xs font-bold tabular-nums shrink-0">
              {totalPoints} Poin
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {appreciationScore.badges.map((badge) => (
              <div
                key={badge.id}
                className={`p-3 rounded-xl border space-y-1.5 ${
                  badge.isUnlocked
                    ? 'bg-[#F2FBC2] border-[#DEF022] text-[#0B291F]'
                    : 'bg-[#F4FBF7] border-[#D1E7DD] text-[#4A7364]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <Award
                    className={`w-5 h-5 shrink-0 ${
                      badge.isUnlocked ? 'text-[#0D5C46]' : 'text-[#4A7364] opacity-60'
                    }`}
                  />
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full border tabular-nums ${
                      badge.isUnlocked
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-white text-[#4A7364] border-[#D1E7DD]'
                    }`}
                  >
                    {badge.isUnlocked ? 'Terbuka' : `${badge.progressPercent}%`}
                  </span>
                </div>
                <h4 className="text-xs font-bold text-[#0B291F] leading-snug pt-0.5">
                  {badge.title}
                </h4>
                <p className="text-xs text-[#4A7364] leading-relaxed">{badge.description}</p>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenDisciplineBadge}
            className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-xs font-semibold text-[#0D5C46] flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <span>Lihat Klasemen &amp; Apresiasi Sekolah</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </section>
    );
  }

  // ── LAYER 3: KEAMANAN & PERANGKAT ───────────────────────────────────────────
  if (currentLayer === 'SECURITY') {
    return (
      <section aria-label="Keamanan dan Perangkat" className="space-y-4 pb-28 md:pb-10">
        {renderSubLayerHeader(SUB_LAYER_TITLES.SECURITY)}

        <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
          <div className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                    Keamanan Perangkat (1 Akun = 1 HP)
                  </p>
                  <p className="text-xs text-[#4A7364] mt-0.5 leading-relaxed">
                    {deviceBindingStatus.message}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border shrink-0 ${deviceDisplay.badgeClassName}`}
              >
                {deviceDisplay.badgeText}
              </span>
            </div>

            {deviceDisplay.desktopSiteWarning && (
              <p className="text-xs text-[#0B291F] font-medium leading-relaxed bg-[#F2FBC2] p-3 rounded-xl border border-[#DEF022]">
                {deviceDisplay.desktopSiteWarning}
              </p>
            )}

            {deviceDisplay.inAppBrowserWarning && (
              <div className="flex items-start gap-2 text-xs text-[#0B291F] font-medium leading-relaxed bg-[#EEF9F4] p-3 rounded-xl border border-[#D1E7DD]">
                <Compass className="w-4 h-4 shrink-0 text-[#0D5C46] mt-0.5" aria-hidden="true" />
                <span>{deviceDisplay.inAppBrowserWarning}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#4A7364] bg-[#F4FBF7] p-3 rounded-xl border border-[#D1E7DD]">
              <div className="min-w-0 wrap-break-word">
                Perangkat Saat Ini:{' '}
                <strong className="text-[#0B291F] font-semibold">
                  {deviceDisplay.currentDeviceLabel}
                </strong>
              </div>
              <div className="min-w-0 sm:text-right wrap-break-word">
                HP Terdaftar:{' '}
                <strong className="text-[#0B291F] font-semibold">
                  {deviceDisplay.registeredDeviceLabel}
                </strong>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onCheckDeviceStatus}
                className="min-h-11 px-3.5 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-xs font-semibold text-[#0D5C46] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>Sinkron Ulang HP</span>
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                  <Fingerprint className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                    Sidik Jari HP (Biometrik)
                  </p>
                  <p className="text-xs text-[#4A7364] mt-0.5 leading-relaxed">
                    {!biometricGate.isUnlocked
                      ? biometricGate.lockReason
                      : isBioEnrolled
                      ? 'Sensor sidik jari HP aktif untuk presensi masuk & pulang di area sekolah (maksimal 100 m).'
                      : 'Daftarkan sidik jari HP ini untuk presensi cepat di area sekolah.'}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border shrink-0 inline-flex items-center gap-1 ${
                  !biometricGate.isUnlocked
                    ? 'bg-[#F4FBF7] text-[#4A7364] border-[#D1E7DD]'
                    : isBioEnrolled
                    ? 'bg-[#EBF9C5] text-[#0B291F] border-[#DEF022]'
                    : 'bg-[#EEF9F4] text-[#0D5C46] border-[#D1E7DD]'
                }`}
              >
                {!biometricGate.isUnlocked ? (
                  <Lock className="w-3 h-3 shrink-0" />
                ) : (
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {!biometricGate.isUnlocked
                    ? `Terkunci (${biometricGate.currentPoints}/${biometricGate.requiredPoints})`
                    : isBioEnrolled
                    ? 'Terdaftar'
                    : 'Siap Daftar'}
                </span>
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onOpenBiometricModal}
                className={`min-h-11 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  biometricGate.isUnlocked
                    ? 'bg-[#0D5C46] hover:bg-[#0A4333] text-white'
                    : 'bg-[#EEF9F4] hover:bg-[#EBF9C5] text-[#0D5C46] border border-[#D1E7DD]'
                }`}
              >
                {biometricGate.isUnlocked ? (
                  <Fingerprint className="w-4 h-4 text-[#DEF022] shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {!biometricGate.isUnlocked
                    ? `Terkunci (${biometricGate.currentPoints}/${biometricGate.requiredPoints} Poin)`
                    : isBioEnrolled
                    ? 'Uji Coba Sidik Jari'
                    : 'Daftarkan Sidik Jari'}
                </span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenChangePin}
            className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Ubah PIN Keamanan 6-Digit
                </p>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Perbarui kata sandi angka pribadi akun Anda
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
          </button>
        </div>
      </section>
    );
  }

  // ── LAYER 4: PENGATURAN ─────────────────────────────────────────────────────
  if (currentLayer === 'SETTINGS') {
    return (
      <section aria-label="Pengaturan Akun dan Aplikasi" className="space-y-4 pb-28 md:pb-10">
        {renderSubLayerHeader(SUB_LAYER_TITLES.SETTINGS)}

        <div className="space-y-2">
          <h3 className="px-1 text-xs font-semibold text-[#4A7364]">Tampilan &amp; Menu</h3>
          <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
            <div className="min-h-12 px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                  {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                    Tampilan Mode Gelap
                  </p>
                  <p className="text-xs text-[#4A7364] leading-snug">
                    {isDark
                      ? 'Aktif — Latar hitam hemat daya'
                      : 'Nonaktif — Tema terang Hijau-Putih-Lemon'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isDark}
                aria-label="Aktifkan atau matikan Mode Gelap"
                onClick={toggleTheme}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  isDark ? 'bg-[#0D5C46] border-[#DEF022]' : 'bg-[#EEF9F4] border-[#D1E7DD]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full transition-transform ${
                    isDark ? 'translate-x-6 bg-[#DEF022]' : 'translate-x-1 bg-[#0D5C46]'
                  }`}
                />
              </button>
            </div>

            {onOpenCustomizeQuickIcons && (
              <button
                type="button"
                onClick={onOpenCustomizeQuickIcons}
                className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                    <LayoutGrid className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                      Atur Menu Utama Beranda
                    </p>
                    <p className="text-xs text-[#4A7364] leading-snug">
                      Pilih 8 pintasan favorit yang tampil di halaman awal
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="px-1 text-xs font-semibold text-[#4A7364]">Notifikasi &amp; Aplikasi</h3>
          <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
            <button
              type="button"
              onClick={onOpenNotificationPreferences}
              className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                    Preferensi Notifikasi &amp; Jam Tenang
                  </p>
                  <p className="text-xs text-[#4A7364] leading-snug">
                    Atur notifikasi push, dering, dan jam hening
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
            </button>

            <button
              type="button"
              onClick={onOpenAppInstall}
              className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                    Pasang atau Unduh Aplikasi SAGA
                  </p>
                  <p className="text-xs text-[#4A7364] leading-snug">
                    Versi Android APK, Windows PC, dan Pintasan PWA
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="px-1 text-xs font-semibold text-[#4A7364]">Suara &amp; Audio Sapaan</h3>
          {voiceSettingsSection}
        </div>
      </section>
    );
  }

  // ── LAYER 5: BANTUAN & INFORMASI ────────────────────────────────────────────
  if (currentLayer === 'INFO') {
    return (
      <section aria-label="Bantuan dan Informasi" className="space-y-4 pb-28 md:pb-10">
        {renderSubLayerHeader(SUB_LAYER_TITLES.INFO)}

        <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
          <button
            type="button"
            onClick={() => onOpenEducation('QR')}
            className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Pusat Edukasi &amp; Panduan Presensi
                </p>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Tips GPS, sidik jari HP, dan sistem poin disiplin
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
          </button>

          <button
            type="button"
            id="btn-guru-open-survey-analytics"
            onClick={onOpenSurveyAnalytics}
            className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <MessageSquareHeart className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Suara Guru &amp; Solusi Sekolah
                </p>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Hasil survei mingguan 100% anonim &amp; tindak lanjut
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
          </button>

          <button
            type="button"
            onClick={onOpenTerms}
            className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <ScrollText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Syarat &amp; Ketentuan Presensi
                </p>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Tata tertib digital, geofence, dan pengajuan izin
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            className="w-full min-h-12 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <Info className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Tentang Aplikasi &amp; Pengembang
                </p>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Informasi resmi aplikasi Smart Absensi Guru
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
          </button>
        </div>

        <p className="text-center text-xs text-[#4A7364]">
          {APP_VERSION_CONFIG.APP_NAME} · Versi {APP_VERSION_CONFIG.BUILD_ID}
        </p>
      </section>
    );
  }

  // ── LAYER 1 (ROOT): PROFIL UTAMA RINGKAS ─────────────────────────────────────
  return (
    <section aria-label="Profil dan Pengaturan Akun Guru" className="space-y-4 pb-28 md:pb-10">
      {/* 1. Kartu Hero Profil */}
      <div className="bg-[#0D5C46] text-white rounded-2xl p-4 shadow-sm space-y-3.5">
        <div className="flex items-start gap-3.5">
          <div className="w-15 h-15 rounded-full overflow-hidden shrink-0 ring-2 ring-[#DEF022] ring-offset-2 ring-offset-[#0D5C46] bg-[#0A4333] text-white flex items-center justify-center font-bold text-xl">
            {user.avatar_url && !avatarFailed ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                width={60}
                height={60}
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-base font-bold text-white leading-snug wrap-break-word">
                {user.full_name}
              </h2>
              {user.role && <VerifiedBadge role={user.role} size="sm" className="shrink-0" />}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#0A4333]/60 text-[#EAF89B] border border-white/15">
                {user.position || 'Guru Pendidik'}
              </span>
              {committeeInfo?.isCommittee && isExamPeriodActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#0A4333]/60 text-[#EAF89B] border border-white/15">
                  <Award className="w-3.5 h-3.5 text-[#DEF022] shrink-0" />
                  <span>{committeeInfo.roleLabel}</span>
                </span>
              )}
            </div>

            <p className="text-xs text-[#EAF89B] font-medium wrap-break-word">{institutionName}</p>
            <p className="text-xs text-white/90 tabular-nums">
              NPP: <strong className="text-white font-semibold">{displayNpp}</strong>
              {user.phone_number ? ` · ${user.phone_number}` : ''}
            </p>
          </div>
        </div>

        {/* 2 Ringkasan Cepat ke Sub-Layer */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => switchLayer('POINTS')}
            className="rounded-xl bg-[#0A4333]/55 hover:bg-[#0A4333]/80 border border-white/10 px-3 py-2 text-left transition-colors cursor-pointer"
          >
            <span className="block text-[11px] font-medium text-[#EAF89B]">Poin Bulan Ini</span>
            <span className="mt-0.5 inline-flex items-center gap-1 text-sm font-bold text-[#DEF022] tabular-nums">
              <Star className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>{biometricGate.currentPoints.toLocaleString('id-ID')} Poin</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchLayer('SECURITY')}
            className="rounded-xl bg-[#0A4333]/55 hover:bg-[#0A4333]/80 border border-white/10 px-3 py-2 text-left transition-colors cursor-pointer"
          >
            <span className="block text-[11px] font-medium text-[#EAF89B]">Sidik Jari HP</span>
            <span className="mt-0.5 inline-flex items-center gap-1 text-sm font-bold text-white tabular-nums">
              {biometricGate.isUnlocked ? (
                <Fingerprint className="w-3.5 h-3.5 text-[#DEF022] shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#EAF89B] shrink-0" />
              )}
              <span className="truncate">{biometricStatusShort}</span>
            </span>
          </button>
        </div>
      </div>

      {/* 2. Switch Peran Ganda (Bila Dual-Role) */}
      {isDualRoleUser && onSwitchRoleMode && (
        <div className="bg-white border border-[#D1E7DD] rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
              <SagaRoleSwitchIcon tone={isDark ? 'dark' : 'light'} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                Mode Admin / Operator
              </p>
              <p className="text-xs text-[#4A7364] leading-snug">Akses pengelolaan sekolah</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSwitchRoleMode}
            className="min-h-10 px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
          >
            Beralih
          </button>
        </div>
      )}

      {/* 3. Daftar Menu Akun Terstruktur (Multi-Layer) */}
      <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
        <button
          type="button"
          onClick={() => switchLayer('POINTS')}
          className="w-full min-h-14 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                Poin &amp; Lencana Disiplin
              </p>
              <p className="text-xs text-[#4A7364] leading-snug">
                Akumulasi {biometricGate.accumulatedBalance.toLocaleString('id-ID')} poin &middot;{' '}
                {unlockedBadgesCount}/{totalBadgesCount} lencana
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => switchLayer('SECURITY')}
          className="w-full min-h-14 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                Keamanan &amp; Perangkat
              </p>
              <p className="text-xs text-[#4A7364] leading-snug">
                {deviceDisplay.badgeText} &middot; Sidik jari &amp; PIN 6-digit
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => switchLayer('SETTINGS')}
          className="w-full min-h-14 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B291F] leading-snug">Pengaturan</p>
              <p className="text-xs text-[#4A7364] leading-snug">
                Mode gelap, notifikasi, audio sapaan &amp; menu
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => switchLayer('INFO')}
          className="w-full min-h-14 px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4FBF7] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                Bantuan &amp; Informasi
              </p>
              <p className="text-xs text-[#4A7364] leading-snug">
                Panduan, Suara Guru, aturan &amp; info aplikasi
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
        </button>
      </div>

      {/* 4. Tombol Keluar Akun & Info Versi */}
      <div className="space-y-3 pt-1">
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-12 px-4 py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar dari Akun</span>
        </button>

        <p className="text-center text-xs text-[#4A7364]">
          {APP_VERSION_CONFIG.APP_NAME} · Versi {APP_VERSION_CONFIG.BUILD_ID}
        </p>
      </div>
    </section>
  );
};
