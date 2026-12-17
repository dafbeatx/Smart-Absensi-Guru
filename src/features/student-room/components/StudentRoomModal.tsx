import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  ExternalLink,
  Gamepad2,
  Globe,
  HeartHandshake,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  HomeroomStudentDevelopmentItem,
  StudentRoomSnapshot,
} from '../../../types/homeroom.types';
import { HomeroomRepository } from '../../../repositories/HomeroomRepository';
import { useAuthStore } from '../../../store/useAuthStore';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import { DEFAULT_GAME_PID_URL } from '../../../config/game-pid.config';
import { extractHomeroomClassFromPosition } from '../../../utils/homeroom-progress.utils';
import { NawasenaEmbedFrame } from '../../homeroom/components/NawasenaEmbedFrame';
import { StudentDevelopmentDetailView } from '../../homeroom/components/StudentDevelopmentDetailView';

export interface StudentRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultClassName?: string;
  token?: string;
  initialTab?: StudentRoomTab;
}

type StudentRoomTab = 'PORTAL' | 'DIRECTORY' | 'SHARE';
const DEFAULT_CLASSES = ['7', '8A', '8B', '9A', '9B', 'SMA'];

const getInitials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'M';

export const StudentRoomModal: React.FC<StudentRoomModalProps> = ({
  isOpen,
  onClose,
  defaultClassName,
  token,
  initialTab = 'PORTAL',
}) => {
  const { user, token: storeToken } = useAuthStore();
  const effectiveToken =
    token ||
    storeToken ||
    (typeof window !== 'undefined' ? localStorage.getItem('smart_absensi_token') : null) ||
    'mock_token';

  const detectedClass = useMemo(
    () => extractHomeroomClassFromPosition(user?.position) || defaultClassName || 'ALL',
    [user?.position, defaultClassName],
  );

  const [activeTab, setActiveTab] = useState<StudentRoomTab>(initialTab);
  const [selectedClass, setSelectedClass] = useState<string>(detectedClass);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<StudentRoomSnapshot | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<HomeroomStudentDevelopmentItem | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useBackHandler({
    id: 'student-room-modal-root',
    isOpen,
    priority: BACK_PRIORITIES.MODAL,
    onBack: () => {
      if (selectedStudent) {
        setSelectedStudent(null);
        return true;
      }
      onClose();
      return true;
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setSelectedClass(detectedClass);
    setSelectedStudent(null);
    setSearchQuery('');
  }, [isOpen, initialTab, detectedClass]);

  const loadSnapshot = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    try {
      const data = await HomeroomRepository.getStudentRoomSnapshot(
        selectedClass,
        '2026/2027',
        effectiveToken,
      );
      setSnapshot(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyinkronkan data Ruang Murid Nawasena.',
      );
    } finally {
      setLoading(false);
    }
  }, [isOpen, selectedClass, effectiveToken]);

  useEffect(() => {
    if (isOpen) {
      void loadSnapshot();
    }
  }, [isOpen, loadSnapshot]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !selectedStudent) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedStudent, onClose]);

  const basePortalUrl = (snapshot?.nawasenaUrl || DEFAULT_GAME_PID_URL).replace(/\/+$/, '');
  const arenaUrl = `${basePortalUrl}/game`;

  const handleCopyText = (key: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Abaikan kegagalan clipboard pada sandbox browser
    }
  };

  const classOptions = useMemo(() => {
    const avail = snapshot?.availableClasses?.length ? snapshot.availableClasses : DEFAULT_CLASSES;
    return ['ALL', ...avail];
  }, [snapshot?.availableClasses]);

  const filteredStudents = useMemo(() => {
    const list = snapshot?.students || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q),
    );
  }, [snapshot?.students, searchQuery]);

  const broadcastTemplate = [
    '*PORTAL RUANG MURID NAWASENA — SMP/SMA TERPADU*',
    `Silakan siswa & orang tua mengakses portal perkembangan karakter dan belajar melalui tautan resmi:`,
    `1. Beranda Portal Siswa: ${basePortalUrl}/`,
    `2. Arena Belajar & Kuis: ${arenaUrl}`,
    `Gunakan nama lengkap dan kelas sesuai daftar hadir sekolah.`,
  ].join('\n');

  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center bg-slate-900/55 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-room-title"
    >
      <div className="bg-[#F8FAFC] w-full h-dvh md:h-[90dvh] md:max-w-5xl rounded-none md:rounded-2xl shadow-2xl flex flex-col overflow-hidden border-0 md:border md:border-slate-200">
        <header className="bg-white border-b border-slate-200 px-4 py-3 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0D5C46] text-white flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="student-room-title"
                  className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate"
                >
                  Ruang Murid Nawasena
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                    snapshot?.nawasenaConnected
                      ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  {snapshot?.nawasenaConnected ? 'Sinkron Live' : 'Terhubung Portal'}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Terintegrasi dengan nawasena-platform-siswa.vercel.app &amp; database poin karakter siswa
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Ruang Murid"
            className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="bg-white border-b border-slate-200 px-4 py-2.5 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('PORTAL')}
              className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === 'PORTAL'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              Portal Nawasena
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('DIRECTORY')}
              className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === 'DIRECTORY'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              Profil &amp; Poin Murid
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('SHARE')}
              className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === 'SHARE'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              Bagikan Akses
            </button>
          </div>

          {activeTab === 'DIRECTORY' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {classOptions.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setSelectedClass(cls)}
                  className={`min-h-9 px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums whitespace-nowrap border transition-colors ${
                    selectedClass === cls
                      ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cls === 'ALL' ? 'Semua' : cls}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {activeTab === 'PORTAL' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Total Murid Terdaftar</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {loading && !snapshot ? '...' : snapshot?.totalStudents ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Cakupan: {selectedClass === 'ALL' ? 'Semua Rombel' : `Kelas ${selectedClass}`}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Sinkron Poin Nawasena</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0D5C46] tabular-nums">
                    {loading && !snapshot ? '...' : snapshot?.nawasenaSyncedCount ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Aktif bertukar data Toren 1 ↔ Toren 2
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Catatan BK Terhubung</p>
                  <p className="mt-1 text-2xl font-extrabold text-sky-700 tabular-nums">
                    {loading && !snapshot ? '...' : snapshot?.publicCounselingCount ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Ditampilkan transparan di akun murid
                  </p>
                </div>
              </div>

              <NawasenaEmbedFrame
                baseUrl={basePortalUrl}
                initialMode="PORTAL"
                connectedLabel={
                  snapshot?.nawasenaConnected
                    ? `Tersambung • ${snapshot.nawasenaSyncedCount} murid aktif di Nawasena`
                    : 'Portal Nawasena siap diakses langsung'
                }
              />
            </div>
          )}

          {activeTab === 'DIRECTORY' && (
            <div className="space-y-4">
              {snapshot && snapshot.topStudents.length > 0 && (
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-600" />
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Peringkat Poin Karakter Nawasena
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Top {snapshot.topStudents.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {snapshot.topStudents.slice(0, 6).map((top, index) => (
                      <div
                        key={top.studentId}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-[#0D5C46] text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              {top.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500">Kelas {top.className}</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-xs font-extrabold tabular-nums shrink-0">
                          +{top.nawasenaPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, kelas, atau NISN murid..."
                    className="w-full min-h-11 pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0D5C46] focus:outline-none text-base sm:text-sm text-slate-900"
                  />
                </div>
              </div>

              {loading ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Menyinkronkan direktori murid dari Nawasena...
                </div>
              ) : error ? (
                <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-rose-700">{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadSnapshot()}
                    className="min-h-11 px-4 py-2 rounded-xl bg-[#0D5C46] text-white text-xs font-bold"
                  >
                    Coba Muat Ulang
                  </button>
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
                  <Users className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">
                    Tidak ada murid yang sesuai pencarian
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredStudents.map((student) => (
                    <button
                      key={student.studentId}
                      type="button"
                      onClick={() => setSelectedStudent(student)}
                      className="text-left bg-white rounded-xl border border-slate-200 hover:border-[#0D5C46] p-3.5 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {student.avatarUrl ? (
                          <img
                            src={student.avatarUrl}
                            alt={student.fullName}
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-[#0D5C46] font-extrabold text-xs flex items-center justify-center shrink-0">
                            {getInitials(student.fullName)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 truncate">
                            {student.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Kelas {student.className} •{' '}
                            {student.averageScore !== null
                              ? `Nilai ${student.averageScore.toFixed(1)}`
                              : 'Belum ada nilai ujian'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-xs font-extrabold tabular-nums">
                          <Award className="w-3 h-3" />
                          {student.nawasenaPoints > 0
                            ? `+${student.nawasenaPoints}`
                            : student.nawasenaPoints}
                        </span>
                        {student.publicToNawasenaCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-700">
                            <HeartHandshake className="w-3 h-3" />
                            {student.publicToNawasenaCount} BK publik
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'SHARE' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-5 h-5 text-[#0D5C46]" />
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Tautan Resmi Portal Murid Nawasena
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bagikan tautan ini kepada murid atau orang tua agar dapat memantau nilai,
                  poin karakter, catatan pembinaan, dan latihan kuis interaktif dari rumah.
                </p>

                <div className="space-y-2.5">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Beranda Ruang Murid
                    </p>
                    <p className="text-xs font-semibold text-slate-900 break-all">
                      {basePortalUrl}/
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopyText('home', `${basePortalUrl}/`)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-[#0D5C46] text-white text-xs font-bold"
                      >
                        {copiedKey === 'home' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === 'home' ? 'Tersalin' : 'Salin Tautan'}
                      </button>
                      <a
                        href={`${basePortalUrl}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Buka
                      </a>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Arena Belajar &amp; Kuis (/game)
                    </p>
                    <p className="text-xs font-semibold text-slate-900 break-all">{arenaUrl}</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopyText('arena', arenaUrl)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        {copiedKey === 'arena' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === 'arena' ? 'Tersalin' : 'Salin Arena'}
                      </button>
                      <a
                        href={arenaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Buka
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Share2 className="w-5 h-5 text-[#0D5C46]" />
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Pesan Pengumuman WhatsApp Kelas
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600">
                    Salin template pesan di bawah ini lalu tempel ke grup WhatsApp kelas atau wali
                    murid.
                  </p>
                  <pre className="whitespace-pre-wrap text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 font-sans leading-relaxed">
                    {broadcastTemplate}
                  </pre>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyText('wa', broadcastTemplate)}
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl bg-[#0D5C46] text-white text-xs font-bold w-full"
                >
                  {copiedKey === 'wa' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedKey === 'wa' ? 'Teks Pengumuman Tersalin!' : 'Salin Pengumuman WhatsApp'}
                </button>
              </div>
            </div>
          )}
        </div>

        <footer className="bg-white border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Sinkronkan Ulang
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-11 px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            Tutup
          </button>
        </footer>
      </div>

      <StudentDevelopmentDetailView
        student={selectedStudent}
        nawasenaUrl={basePortalUrl}
        onClose={() => setSelectedStudent(null)}
        onOpenNawasenaPortal={() => {
          setSelectedStudent(null);
          setActiveTab('PORTAL');
        }}
      />
    </div>
  );
};
