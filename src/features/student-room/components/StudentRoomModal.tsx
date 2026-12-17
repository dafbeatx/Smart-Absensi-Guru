import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Gamepad2,
  HeartHandshake,
  RefreshCw,
  Search,
  Share2,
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
        err instanceof Error ? err.message : 'Gagal memuat data Ruang Murid. Silakan coba lagi.',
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
      // Abaikan jika browser memblokir clipboard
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
    '*INFO PORTAL SISWA & ORANG TUA*',
    'Ayah/Bunda dan ananda dapat memantau poin kebaikan, catatan guru, serta latihan kuis belajar di rumah lewat link berikut:',
    `1. Portal Siswa: ${basePortalUrl}/`,
    `2. Arena Belajar & Kuis: ${arenaUrl}`,
    'Silakan pilih nama anak dan kelas sesuai absen sekolah.',
  ].join('\n');

  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center bg-slate-900/60 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-room-title"
    >
      <div className="bg-[#F8FAFC] w-full h-dvh md:h-[90dvh] md:max-w-120 rounded-none md:rounded-2xl shadow-2xl flex flex-col overflow-hidden border-0 md:border md:border-slate-200">
        {/* Sticky Header Mobile */}
        <header className="bg-white border-b border-slate-200 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] shrink-0 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-5 h-5 md:hidden" />
              <X className="w-5 h-5 hidden md:block" />
            </button>
            <div className="min-w-0">
              <h2
                id="student-room-title"
                className="text-base font-extrabold text-slate-900 tracking-tight truncate"
              >
                Ruang Murid
              </h2>
              <p className="text-xs text-slate-600 truncate">
                Portal belajar, nilai, dan sikap anak
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${
              snapshot?.nawasenaConnected
                ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            {snapshot?.nawasenaConnected ? 'Terhubung' : 'Portal Anak'}
          </span>
        </header>

        {/* 3 Tab Sederhana */}
        <div className="bg-white border-b border-slate-200 px-4 py-2.5 shrink-0 space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('PORTAL')}
              className={`min-h-10 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'PORTAL'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
              <span>Portal Anak</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('DIRECTORY')}
              className={`min-h-10 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'DIRECTORY'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span>Daftar &amp; Poin</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('SHARE')}
              className={`min-h-10 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'SHARE'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Bagikan Link</span>
            </button>
          </div>

          {activeTab === 'DIRECTORY' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {classOptions.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setSelectedClass(cls)}
                  className={`min-h-10 px-3 py-1 rounded-xl text-xs font-bold tabular-nums whitespace-nowrap border cursor-pointer transition-colors ${
                    selectedClass === cls
                      ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cls === 'ALL' ? 'Semua Kelas' : cls === 'SMA' ? 'SMA' : `Kelas ${cls}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Konten Gulir 1 Kolom Mobile */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
          {activeTab === 'PORTAL' && (
            <div className="flex flex-col h-full min-h-[66dvh] space-y-2.5">
              <div className="bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700">
                  {loading && !snapshot
                    ? 'Memeriksa data siswa...'
                    : `${snapshot?.totalStudents ?? 0} murid terdaftar • ${snapshot?.nawasenaSyncedCount ?? 0} aktif di portal`}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('SHARE')}
                  className="font-bold text-[#0D5C46] shrink-0 cursor-pointer"
                >
                  Panduan Ortu &rarr;
                </button>
              </div>

              <NawasenaEmbedFrame
                baseUrl={basePortalUrl}
                initialMode="PORTAL"
                connectedLabel={
                  snapshot?.nawasenaConnected
                    ? `Portal Siswa aktif (${snapshot.nawasenaSyncedCount} murid)`
                    : 'Portal Siswa siap digunakan'
                }
              />
            </div>
          )}

          {activeTab === 'DIRECTORY' && (
            <div className="space-y-4">
              {snapshot && snapshot.topStudents.length > 0 && (
                <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Poin Sikap Terbaik
                    </h3>
                  </div>
                  <div className="space-y-2">
                    {snapshot.topStudents.slice(0, 3).map((top, index) => (
                      <div
                        key={top.studentId}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#0D5C46] text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {top.fullName}
                            </p>
                            <p className="text-xs text-slate-600">Kelas {top.className}</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-xs font-extrabold tabular-nums shrink-0">
                          +{top.nawasenaPoints} poin
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ketik nama anak atau kelas..."
                    className="w-full min-h-12 pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0D5C46] focus:outline-none text-base text-slate-900"
                  />
                </div>
              </div>

              {loading ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
                  Sedang memuat daftar anak...
                </div>
              ) : error ? (
                <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-rose-700">{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadSnapshot()}
                    className="min-h-12 px-5 py-2.5 rounded-xl bg-[#0D5C46] text-white text-sm font-bold cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <Users className="w-9 h-9 text-slate-300 mx-auto" />
                  <p className="text-base font-bold text-slate-800">
                    Nama anak belum ditemukan
                  </p>
                  <p className="text-sm text-slate-600">
                    Pastikan ejaan nama benar atau pilih kelas yang sesuai di atas.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredStudents.map((student) => (
                    <button
                      key={student.studentId}
                      type="button"
                      onClick={() => setSelectedStudent(student)}
                      className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-[#0D5C46] p-3.5 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {student.avatarUrl ? (
                          <img
                            src={student.avatarUrl}
                            alt={student.fullName}
                            className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 text-[#0D5C46] font-extrabold text-sm flex items-center justify-center shrink-0">
                            {getInitials(student.fullName)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 truncate">
                            {student.fullName}
                          </p>
                          <p className="text-xs text-slate-600 tabular-nums mt-0.5">
                            Kelas {student.className} •{' '}
                            {student.averageScore !== null
                              ? `Nilai ${student.averageScore.toFixed(1)}`
                              : 'Nilai belum keluar'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex flex-col items-end gap-1">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-xs font-extrabold tabular-nums">
                            <Award className="w-3.5 h-3.5" />
                            {student.nawasenaPoints > 0
                              ? `+${student.nawasenaPoints}`
                              : student.nawasenaPoints}
                          </span>
                          {student.publicToNawasenaCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800">
                              <HeartHandshake className="w-3 h-3" />
                              {student.publicToNawasenaCount} catatan
                            </span>
                          )}
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'SHARE' && (
            <div className="space-y-4">
              {/* Panduan 3 Langkah Mudah untuk Orang Tua */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-base font-extrabold text-slate-900">
                  Cara Mudah Orang Tua Membuka Portal
                </h3>
                <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#0D5C46] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>Ketuk tautan Portal Siswa di bawah ini langsung dari HP orang tua atau anak.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#0D5C46] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>Pilih nama lengkap dan kelas anak sesuai daftar absen sekolah.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#0D5C46] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <span>Orang tua dapat memantau poin kebaikan, catatan guru, serta Arena Belajar anak di rumah.</span>
                  </li>
                </ol>
              </div>

              {/* Tautan Portal */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                    1. Portal Utama Siswa &amp; Orang Tua
                  </p>
                  <p className="text-sm font-semibold text-slate-900 break-all">
                    {basePortalUrl}/
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyText('home', `${basePortalUrl}/`)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 rounded-xl bg-[#0D5C46] text-white text-xs font-bold cursor-pointer"
                    >
                      {copiedKey === 'home' ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{copiedKey === 'home' ? 'Tersalin!' : 'Salin Link'}</span>
                    </button>
                    <a
                      href={`${basePortalUrl}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Buka Link</span>
                    </a>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                    2. Arena Belajar &amp; Latihan Kuis
                  </p>
                  <p className="text-sm font-semibold text-slate-900 break-all">{arenaUrl}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyText('arena', arenaUrl)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                    >
                      {copiedKey === 'arena' ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{copiedKey === 'arena' ? 'Tersalin!' : 'Salin Link'}</span>
                    </button>
                    <a
                      href={arenaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Buka Arena</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Template WhatsApp Ramah Orang Tua */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-[#0D5C46]" />
                  <h3 className="text-base font-extrabold text-slate-900">
                    Kirim ke Grup WhatsApp Orang Tua
                  </h3>
                </div>
                <pre className="whitespace-pre-wrap text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5 font-sans leading-relaxed">
                  {broadcastTemplate}
                </pre>
                <button
                  type="button"
                  onClick={() => handleCopyText('wa', broadcastTemplate)}
                  className="inline-flex items-center justify-center gap-2 min-h-12 px-4 py-2.5 rounded-xl bg-[#0D5C46] text-white text-sm font-bold w-full cursor-pointer"
                >
                  {copiedKey === 'wa' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>
                    {copiedKey === 'wa'
                      ? 'Pesan Tersalin — Siap Tempel di WhatsApp!'
                      : 'Salin Pesan untuk Orang Tua'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar Ramah Jempol */}
        <footer className="bg-white border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-12 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-sm font-bold text-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Perbarui</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex-1 inline-flex items-center justify-center min-h-12 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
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
