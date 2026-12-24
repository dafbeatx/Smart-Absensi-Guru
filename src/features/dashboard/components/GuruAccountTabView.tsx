import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  ChevronRight,
  Download,
  Fingerprint,
  Info,
  KeyRound,
  Lock,
  LogOut,
  MessageSquareHeart,
  Moon,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  History,
  Compass,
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
  onCheckDeviceStatus: () => void;
  onOpenBiometricModal: () => void;
  onOpenChangePin: () => void;
  onOpenNotificationPreferences: () => void;
  onOpenAppInstall: () => void;
  onOpenEducation: (tab: 'QR' | 'BIOMETRIC' | 'POINTS' | 'SECURITY') => void;
  onOpenTerms: () => void;
  onOpenSurveyAnalytics: () => void;
  onOpenAbout: () => void;
  onOpenPointHistory: () => void;
  onOpenDisciplineBadge: () => void;
  onLogout: () => void;
}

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
  onCheckDeviceStatus,
  onOpenBiometricModal,
  onOpenChangePin,
  onOpenNotificationPreferences,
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
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const isDark = theme === 'dark';

  useEffect(() => {
    setAvatarFailed(false);
  }, [user.avatar_url]);

  const initial = user.full_name ? user.full_name.trim().charAt(0).toUpperCase() : 'G';
  const deviceDisplay = resolveDeviceBindingDisplay(deviceBindingStatus, deviceUUID);
  const displayNpp = user.nip && !user.nip.startsWith('NIP_') ? user.nip : '-';

  return (
    <section aria-label="Profil dan Pengaturan Akun Guru" className="space-y-4 pb-28 md:pb-10">
      {/* 1. Kartu Hero Profil (Seragam Hijau-Putih-Lemon) */}
      <div className="bg-[#0D5C46] text-white rounded-2xl p-4 shadow-sm space-y-3.5 relative overflow-hidden">
        <div className="flex items-start gap-3.5">
          <div className="w-16 h-16 rounded-full overflow-hidden shrink-0 ring-2 ring-[#DEF022] ring-offset-2 ring-offset-[#0D5C46] bg-[#0A4333] text-white flex items-center justify-center font-bold text-xl">
            {user.avatar_url && !avatarFailed ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                width={64}
                height={64}
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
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

            <div className="text-xs text-[#EAF89B] space-y-0.5 leading-snug">
              <p className="font-medium wrap-break-word">{institutionName}</p>
              <p className="text-white/90 tabular-nums">
                NPP: <strong className="text-white font-semibold">{displayNpp}</strong>
                {user.phone_number ? ` · ${user.phone_number}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Bilah Poin Guru & Akses Cepat Riwayat */}
        <div className="bg-[#0A4333]/40 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenPointHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DEF022] text-[#0B291F] text-xs font-bold tabular-nums hover:bg-[#EBF53B] transition-colors cursor-pointer min-h-8"
          >
            <Star className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>{totalPoints} Poin Disiplin</span>
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenPointHistory}
              className="text-xs font-semibold text-[#EAF89B] hover:text-white inline-flex items-center gap-1 min-h-9 cursor-pointer transition-colors"
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>Riwayat</span>
            </button>
            <button
              type="button"
              onClick={onOpenDisciplineBadge}
              className="text-xs font-semibold text-[#EAF89B] hover:text-white inline-flex items-center gap-1 min-h-9 cursor-pointer transition-colors"
            >
              <Award className="w-3.5 h-3.5 shrink-0" />
              <span>Klasemen</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Akses Peran Ganda (Bila Dual-Role) */}
      {isDualRoleUser && onSwitchRoleMode && (
        <div className="bg-white border border-[#D1E7DD] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
                <SagaRoleSwitchIcon tone={isDark ? 'dark' : 'light'} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#0B291F] leading-snug">
                  Akses Peran Ganda
                </h3>
                <p className="text-xs text-[#4A7364] leading-snug">
                  Aktif saat ini: Mode Guru Pendidik
                </p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EBF9C5] text-[#0B291F] border border-[#DEF022] shrink-0">
              Dual-Role
            </span>
          </div>
          <button
            type="button"
            onClick={onSwitchRoleMode}
            className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <SagaRoleSwitchIcon tone="dark" className="w-4 h-4 shrink-0" />
            <span>Beralih ke Mode Admin / Operator</span>
          </button>
        </div>
      )}

      {/* 3. Kartu Akumulasi Poin Bulanan & Penukaran Sidik Jari */}
      {accountPointSection}

      {/* 4. Kelompok Menu: Keamanan & Perangkat */}
      <div className="space-y-2">
        <h3 className="px-1 text-xs font-semibold text-[#4A7364]">Keamanan &amp; Perangkat</h3>
        <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
          {/* Baris A: Ikatan 1 Akun = 1 HP */}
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
                <strong className="text-[#0B291F] font-semibold">{deviceDisplay.currentDeviceLabel}</strong>
              </div>
              <div className="min-w-0 sm:text-right wrap-break-word">
                HP Terdaftar:{' '}
                <strong className="text-[#0B291F] font-semibold">{deviceDisplay.registeredDeviceLabel}</strong>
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

          {/* Baris B: Sidik Jari HP (Biometrik) */}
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

          {/* Baris C: Ubah PIN 6-Digit */}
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
      </div>

      {/* 5. Kelompok Menu: Preferensi & Aplikasi */}
      <div className="space-y-2">
        <h3 className="px-1 text-xs font-semibold text-[#4A7364]">Preferensi &amp; Aplikasi</h3>
        <div className="bg-white border border-[#D1E7DD] rounded-2xl divide-y divide-[#E6F2EC] overflow-hidden">
          {/* Sakelar Mode Gelap */}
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
                  {isDark ? 'Aktif — Latar hitam hemat daya' : 'Nonaktif — Tema terang Hijau-Putih-Lemon'}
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
                isDark
                  ? 'bg-[#0D5C46] border-[#DEF022]'
                  : 'bg-[#EEF9F4] border-[#D1E7DD]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full transition-transform ${
                  isDark
                    ? 'translate-x-6 bg-[#DEF022]'
                    : 'translate-x-1 bg-[#0D5C46]'
                }`}
              />
            </button>
          </div>

          {/* Pengaturan Notifikasi Push & Jam Tenang */}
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
                  Atur dorongan notifikasi, dering, dan jam hening
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#4A7364] shrink-0" />
          </button>

          {/* Pasang / Unduh Aplikasi PWA & APK */}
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

      {/* 6. Pengaturan Suara & Audio Sapaan */}
      {voiceSettingsSection}

      {/* 7. Ringkasan Lencana Apresiasi Sekolah */}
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

      {/* 8. Kelompok Menu: Panduan, Suara Guru & Informasi */}
      <div className="space-y-2">
        <h3 className="px-1 text-xs font-semibold text-[#4A7364]">Panduan &amp; Informasi</h3>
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
      </div>

      {/* 9. Tombol Keluar Akun & Info Versi */}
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
