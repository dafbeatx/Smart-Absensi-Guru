import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Award,
  BookOpen,
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Phone,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { SagaDeviceShieldIcon } from '../../../components/ui/SagaServiceIcons';
import { AuditLogger } from '../../../services/audit-logger.service';
import { useAuthStore } from '../../../store/useAuthStore';
import { AuthRepository } from '../../../repositories/AuthRepository';
import { useToastStore } from '../../../store/useToastStore';
import { ProviderFactory } from '../../../providers/provider-factory';
import type {
  UserProfile,
  RoleCode,
  TeacherPointLog,
  AdminDeviceOverviewEntry,
} from '../../../types/database.types';
import { formatDevicePlatformLabel } from '../../../utils/device.utils';
import { TeacherPointHistoryModal } from '../../guru/components/TeacherPointHistoryModal';
import { convertToWebP, formatFileSize } from '../../../utils/image.utils';
import { handleAppError } from '../../../utils/error.utils';
import { TeacherPointReconciliationService } from '../../../services/teacher-point-reconciliation.service';
import {
  ExamCommitteeRepository,
  EXAM_COMMITTEE_CHANGED_EVENT,
} from '../../../repositories/ExamCommitteeRepository';
import {
  AdministrationRepository,
  ADMIN_YEAR_CHANGED_EVENT,
} from '../../../repositories/AdministrationRepository';
import type { ExamCommitteeMember, CommitteeRole } from '../../../types/exam-schedule.types';
import {
  OFFICIAL_SCHOOL_SUBJECTS,
  normalizeSubjectName,
} from '../../../config/school-subjects.config';

export interface TeacherManagementTableProps {
  teachers: UserProfile[];
  onTeachersChange: (updatedTeachers: UserProfile[]) => void;
  isReadOnly?: boolean;
  syncStatus?: 'LIVE_SERVER' | 'OFFLINE_CACHE' | 'ERROR_FALLBACK';
}

export const TeacherManagementTable: React.FC<TeacherManagementTableProps> = ({
  teachers,
  onTeachersChange,
  isReadOnly = false,
  syncStatus = 'LIVE_SERVER',
}) => {
  const { user } = useAuthStore();
  const { showToast } = useToastStore();

  const effectiveReadOnly = isReadOnly || user?.role === 'KEPSEK';

  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<'ALL' | 'GURU' | 'KEPSEK' | 'ADMIN'>('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isResetPinOpen, setIsResetPinOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState<UserProfile | null>(null);
  const [selectedTeacherForPoints, setSelectedTeacherForPoints] = useState<UserProfile | null>(null);
  const [isPointHistoryModalOpen, setIsPointHistoryModalOpen] = useState(false);
  const [allPointLogs, setAllPointLogs] = useState<TeacherPointLog[]>([]);
  const [isSyncingPoints, setIsSyncingPoints] = useState(false);
  const [deviceOverviewMap, setDeviceOverviewMap] = useState<Record<string, AdminDeviceOverviewEntry>>({});
  const [isResetDeviceModalOpen, setIsResetDeviceModalOpen] = useState(false);
  const [resetDeviceTeacher, setResetDeviceTeacher] = useState<UserProfile | null>(null);
  const [resetDeviceReason, setResetDeviceReason] = useState('');
  const [isResettingDevice, setIsResettingDevice] = useState(false);

  const loadDeviceOverview = useCallback(async () => {
    try {
      const provider = ProviderFactory.getProvider();
      if (!provider.getAdminDeviceOverview) return;
      const authToken = useAuthStore.getState().token || '';
      const overview = await provider.getAdminDeviceOverview(authToken);
      if (overview) {
        setDeviceOverviewMap(overview);
      }
    } catch {
      // ignore fallback errors before migration
    }
  }, []);

  useEffect(() => {
    void loadDeviceOverview();
    const handleDeviceResetEvt = () => {
      void loadDeviceOverview();
    };
    window.addEventListener('smart_absensi_device_reset', handleDeviceResetEvt);
    return () => {
      window.removeEventListener('smart_absensi_device_reset', handleDeviceResetEvt);
    };
  }, [loadDeviceOverview]);

  const handleSyncAllPoints = async () => {
    if (isSyncingPoints) return;
    setIsSyncingPoints(true);
    try {
      const token = useAuthStore.getState().token || '';
      const logs = await TeacherPointReconciliationService.reconcileAllTeachers(token, true);
      setAllPointLogs(logs || []);
      try {
        localStorage.setItem('smart_absensi_teacher_point_history', JSON.stringify(logs || []));
      } catch {}

      // Dispatch global event agar seluruh komponen dan dashboard guru/admin ter-refresh serempak
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smart_absensi_points_updated'));
      }

      showToast('success', 'Sinkronisasi Berhasil', 'Poin kedisiplinan seluruh guru berhasil disinkronkan!');
    } catch (err) {
      console.error('Failed to sync all teacher points:', err);
      showToast('error', 'Sinkronisasi Gagal', 'Gagal menyinkronkan poin guru. Silakan coba lagi.');
    } finally {
      setIsSyncingPoints(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const loadPoints = async () => {
      try {
        const provider = ProviderFactory.getProvider();
        const logs = await provider.getTeacherPointHistory('ALL');
        if (isMounted) {
          setAllPointLogs(logs || []);
        }
      } catch (err) {
        console.warn('Failed to load teacher point history in TeacherManagementTable:', err);
      }
    };
    loadPoints();

    const handlePointsUpdated = () => {
      loadPoints();
    };
    window.addEventListener('smart_absensi_points_updated', handlePointsUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('smart_absensi_points_updated', handlePointsUpdated);
    };
  }, []);

  // Exam Committee Management State
  const [committeeMembers, setCommitteeMembers] = useState<ExamCommitteeMember[]>([]);
  const [committeeRole, setCommitteeRole] = useState<CommitteeRole | 'NONE'>('NONE');

  useEffect(() => {
    let isMounted = true;
    const loadCommittee = async () => {
      try {
        const activeYear = AdministrationRepository.getActiveAcademicYear();
        const members = await ExamCommitteeRepository.getCommitteeMembers(activeYear);
        if (isMounted) {
          setCommitteeMembers(members || []);
        }
      } catch (err) {
        console.warn('Failed to load committee members in TeacherManagementTable:', err);
      }
    };
    loadCommittee();

    const handleCommitteeChanged = () => {
      loadCommittee();
    };

    window.addEventListener(EXAM_COMMITTEE_CHANGED_EVENT, handleCommitteeChanged);
    window.addEventListener(ADMIN_YEAR_CHANGED_EVENT, handleCommitteeChanged);
    return () => {
      isMounted = false;
      window.removeEventListener(EXAM_COMMITTEE_CHANGED_EVENT, handleCommitteeChanged);
      window.removeEventListener(ADMIN_YEAR_CHANGED_EVENT, handleCommitteeChanged);
    };
  }, []);

  const teacherCommitteeMap = useMemo(() => {
    const map: Record<string, { role: CommitteeRole; label: string }> = {};
    (committeeMembers || []).forEach((m) => {
      if (m.isActive) {
        const label =
          m.role === 'PENANGGUNG_JAWAB' ? 'Penanggung Jawab' :
          m.role === 'KETUA' ? 'Ketua Panitia' :
          m.role === 'SEKRETARIS' ? 'Sekretaris Panitia' :
          m.role === 'BENDAHARA' ? 'Bendahara Panitia' : 'Anggota Panitia';
        map[m.userId] = { role: m.role, label };
        if (m.npp) map[`npp_${m.npp}`] = { role: m.role, label };
        if (m.fullName) map[`name_${m.fullName.trim().toLowerCase()}`] = { role: m.role, label };
      }
    });
    return map;
  }, [committeeMembers]);

  const currentMonthPrefix = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }, []);

  const teacherPointsMap = useMemo(() => {
    const map: Record<string, number> = {};
    const hasLogs = (allPointLogs || []).some(
      (log) =>
        (log.date && log.date.startsWith(currentMonthPrefix)) ||
        (!log.date && log.created_at && log.created_at.startsWith(currentMonthPrefix))
    );

    if (hasLogs) {
      (allPointLogs || []).forEach((log) => {
        // Siklus Poin Bulanan: Hanya hitung poin transaksi bulan berjalan (reset ke 0 pada tanggal 1 awal bulan)
        if (
          (log.date && log.date.startsWith(currentMonthPrefix)) ||
          (!log.date && log.created_at && log.created_at.startsWith(currentMonthPrefix))
        ) {
          map[log.user_id] = (map[log.user_id] || 0) + log.points;
        }
      });
    }
    return map;
  }, [allPointLogs, currentMonthPrefix]);

  // Form states
  const [fullName, setFullName] = useState('');
  const [nip, setNip] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('');
  const [teachingAssignment, setTeachingAssignment] = useState('');
  const [role, setRole] = useState<RoleCode>('GURU');
  const [newPin, setNewPin] = useState('123456');
  const [showResetPin, setShowResetPin] = useState(false);
  const [isGlobalResetPinOpen, setIsGlobalResetPinOpen] = useState(false);
  const [isResettingGlobalPins, setIsResettingGlobalPins] = useState(false);
  const [excludeSelfOnGlobalReset, setExcludeSelfOnGlobalReset] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [isResettingPin, setIsResettingPin] = useState(false);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  const filteredTeachers = (teachers || []).filter((t) => {
    if (!t) return false;
    const name = (t.full_name || '').toLowerCase();
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      name.includes(query) ||
      (t.nip && t.nip.includes(searchQuery)) ||
      String(t.phone_number || '').includes(searchQuery) ||
      (t.teaching_assignment && (
        Array.isArray(t.teaching_assignment)
          ? t.teaching_assignment.join(' ').toLowerCase().includes(query)
          : String(t.teaching_assignment).toLowerCase().includes(query)
      ));

    const matchesRole =
      filterRole === 'ALL' ||
      t.role === filterRole ||
      (filterRole === 'ADMIN' && (t.role === 'ADMIN' || t.role === 'OPERATOR'));
    return matchesSearch && matchesRole;
  });

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveReadOnly) {
      showToast('warning', 'Akses Ditolak', 'Peran Kepala Sekolah / Mode Lihat Saja tidak dapat menambah akun guru.');
      return;
    }
    const newTeacher: UserProfile = {
      id: 'usr_' + Date.now(),
      nip: nip.trim() ? nip.trim() : null,
      full_name: fullName,
      phone_number: phone,
      role,
      position,
      teaching_assignment: teachingAssignment.trim() || undefined,
      avatar_url: avatarUrl,
      is_active: true,
      must_change_pin: true,
      created_at: new Date().toISOString(),
    };

    setIsSubmittingAdd(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      const createdUser = await provider.createUser(newTeacher, token);
      const savedUser = createdUser || newTeacher;

      const updated = [...teachers, savedUser];
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      if (committeeRole !== 'NONE') {
        await ExamCommitteeRepository.setTeacherCommitteeRole(savedUser, committeeRole);
      }

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'ADD_USER',
        targetEntity: 'Users',
        newValue: JSON.stringify(savedUser),
        reason: `Pendaftaran akun ${role} baru oleh Admin Website: ${fullName}`,
      });

      showToast(
        'success',
        'Pengguna Berhasil Ditambahkan!',
        `${fullName} (${role}) telah terdaftar dengan PIN awal default: 123456.`
      );
      setIsAddModalOpen(false);
      setFullName('');
      setNip('');
      setPhone('');
      setPosition('');
      setTeachingAssignment('');
      setCommitteeRole('NONE');
      setAvatarUrl(null);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleAddTeacher', 'Gagal Menambahkan Pengguna Baru');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const handleOpenAddModal = () => {
    if (effectiveReadOnly) {
      showToast('warning', 'Akses Ditolak', 'Peran Kepala Sekolah / Mode Lihat Saja tidak dapat menambah akun guru.');
      return;
    }
    setFullName('');
    setNip('');
    setPhone('');
    setPosition('');
    setTeachingAssignment('');
    setRole('GURU');
    setAvatarUrl(null);
    setCommitteeRole('NONE');
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (t: UserProfile) => {
    if (effectiveReadOnly) {
      showToast('warning', 'Akses Ditolak', 'Peran Kepala Sekolah / Mode Lihat Saja tidak dapat mengubah data akun guru.');
      return;
    }
    setSelectedTeacher(t);
    setFullName(t.full_name);
    setNip(t.nip && !t.nip.startsWith('NIP_') ? t.nip : '');
    setPhone(t.phone_number || '');
    setPosition(t.position || '');
    const rawSubj = Array.isArray(t.teaching_assignment)
      ? t.teaching_assignment.join(', ')
      : (t.teaching_assignment || '');
    setTeachingAssignment(rawSubj ? normalizeSubjectName(rawSubj) : '');
    setRole(t.role);
    setAvatarUrl(t.avatar_url || null);

    const comm =
      teacherCommitteeMap[t.id] ||
      (t.nip ? teacherCommitteeMap[`npp_${t.nip}`] : undefined) ||
      (t.full_name ? teacherCommitteeMap[`name_${t.full_name.trim().toLowerCase()}`] : undefined);
    setCommitteeRole(comm ? comm.role : 'NONE');

    setIsEditModalOpen(true);
  };

  const handleOpenPhotoModal = (t: UserProfile) => {
    if (effectiveReadOnly) {
      showToast('warning', 'Akses Ditolak', 'Peran Kepala Sekolah / Mode Lihat Saja tidak dapat mengubah foto profil.');
      return;
    }
    setSelectedTeacher(t);
    setAvatarUrl(t.avatar_url || null);
    setIsPhotoModalOpen(true);
  };

  const handleSavePhotoDirectly = async () => {
    if (effectiveReadOnly || !selectedTeacher) return;

    const updates: Partial<UserProfile> = {
      avatar_url: avatarUrl,
    };

    setIsSavingPhoto(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      await provider.updateUser(selectedTeacher.id, updates, token);

      const updated = teachers.map((t) =>
        t.id === selectedTeacher.id ? { ...t, avatar_url: avatarUrl } : t
      );
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      if (user && selectedTeacher && (user.id === selectedTeacher.id || user.nip === selectedTeacher.nip)) {
        useAuthStore.getState().updateUserProfile(updates);
      }

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'EDIT_USER_PHOTO',
        targetEntity: 'Users',
        newValue: JSON.stringify({ user_id: selectedTeacher.id, avatar_url: avatarUrl }),
        reason: `Pembaruan foto profil guru ${selectedTeacher.full_name} oleh Admin Website`,
      });

      showToast('success', 'Foto Profil Berhasil Disimpan!', `Foto profil ${selectedTeacher.full_name} telah tersinkronisasi ke seluruh perangkat.`);
      setIsPhotoModalOpen(false);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleSavePhotoDirectly', 'Gagal Menyimpan Foto Profil');
    } finally {
      setIsSavingPhoto(false);
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (effectiveReadOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'File Terlalu Besar', 'Maksimal ukuran foto profile adalah 10MB.');
      return;
    }

    setIsUploadingAvatar(true);
    try {
      // Auto convert to WebP (max 400x400px, 80% quality)
      const webpFile = await convertToWebP(file, 400, 400, 0.8);
      const originalSizeStr = formatFileSize(file.size);
      const compressedSizeStr = formatFileSize(webpFile.size);

      const provider = ProviderFactory.getProvider();
      let uploadedUrl = '';
      if (selectedTeacher && 'uploadAvatar' in provider && typeof (provider as any).uploadAvatar === 'function') {
        uploadedUrl = await (provider as any).uploadAvatar(selectedTeacher.id, webpFile);
      } else {
        uploadedUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = (err) => reject(err);
          reader.readAsDataURL(webpFile);
        });
      }
      setAvatarUrl(uploadedUrl);
      showToast(
        'success',
        'Foto Berhasil Dikompresi (WebP)!',
        `Ukuran foto diperkecil dari ${originalSizeStr} menjadi ${compressedSizeStr} (Hemat Storage Supabase).`
      );
    } catch (err) {
      console.warn('Failed to upload avatar:', err);
      showToast('error', 'Gagal Unggah Foto', 'Gagal memproses & mengompresi foto profil ke format WebP.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleEditTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveReadOnly || !selectedTeacher) return;

    const updates: Partial<UserProfile> = {
      full_name: fullName,
      nip: nip.trim() ? nip.trim() : null,
      phone_number: phone,
      position: position,
      teaching_assignment: teachingAssignment.trim() || undefined,
      role: role,
      avatar_url: avatarUrl,
    };

    setIsSubmittingEdit(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      await provider.updateUser(selectedTeacher.id, updates, token);

      const updated = teachers.map((t) =>
        t.id === selectedTeacher.id ? { ...t, ...updates } : t
      );
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      if (user && selectedTeacher && (user.id === selectedTeacher.id || (Boolean(user.nip) && user.nip === selectedTeacher.nip))) {
        useAuthStore.getState().updateUserProfile(updates);
      }

      // Update committee role in ExamCommitteeRepository
      await ExamCommitteeRepository.setTeacherCommitteeRole(
        { ...selectedTeacher, ...updates } as UserProfile,
        committeeRole
      );

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'EDIT_USER',
        targetEntity: 'Users',
        newValue: JSON.stringify(updates),
        reason: `Pembaruan data akun ${fullName} (${role}) oleh Admin Website`,
      });

      showToast('success', 'Data Pengguna Berhasil Diperbarui!', `Profil ${fullName} telah diperbarui di database & frontend.`);
      setIsEditModalOpen(false);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleEditTeacherSubmit', 'Gagal Memperbarui Data Pengguna');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleResetPin = async () => {
    if (effectiveReadOnly || !selectedTeacher || newPin.length !== 6) return;

    setIsResettingPin(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      await provider.resetPin(selectedTeacher.id, newPin, token);

      const updated = teachers.map((t) =>
        t.id === selectedTeacher.id ? { ...t, must_change_pin: true } : t
      );
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'RESET_PIN',
        targetEntity: 'Users',
        newValue: JSON.stringify({ pin_reset: true, must_change_pin: true }),
        reason: `Reset PIN 6-digit oleh Admin Website untuk ${selectedTeacher.full_name}`,
      });

      showToast('success', 'Reset PIN Berhasil!', `PIN sementara untuk ${selectedTeacher.full_name} adalah ${newPin} (Wajib buat PIN baru saat login berikutnya).`);
      setIsResetPinOpen(false);
      setSelectedTeacher(null);
      setNewPin('123456');
      setShowResetPin(false);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleResetPin', 'Gagal Melakukan Reset PIN');
    } finally {
      setIsResettingPin(false);
    }
  };

  const handleGlobalResetPinsToDefault = async () => {
    if (effectiveReadOnly) return;

    setIsResettingGlobalPins(true);
    try {
      const token = useAuthStore.getState().token || '';
      const result = await AuthRepository.resetAllPinsToDefault(token, {
        excludeSelf: excludeSelfOnGlobalReset,
      });

      const updated = teachers.map((t) => {
        const isExcludedSelf = excludeSelfOnGlobalReset && user?.id && t.id === user.id;
        const isActive = t.is_active !== false;
        if (!isActive || isExcludedSelf) return t;
        return { ...t, must_change_pin: true };
      });
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'RESET_PIN',
        targetEntity: 'Users',
        newValue: JSON.stringify({
          global_pin_reset: true,
          default_pin: '123456',
          must_change_pin: true,
          exclude_self: excludeSelfOnGlobalReset,
          reset_count: result.resetCount,
        }),
        reason: `Reset PIN global ke default 123456 oleh Admin (${result.resetCount} akun aktif, wajib buat PIN baru saat masuk)`,
      });

      showToast('success', 'Reset PIN Global Berhasil!', result.message);
      setIsGlobalResetPinOpen(false);
      setExcludeSelfOnGlobalReset(false);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleGlobalResetPinsToDefault', 'Gagal Melakukan Reset PIN Global');
    } finally {
      setIsResettingGlobalPins(false);
    }
  };

  const handleOpenResetDeviceModal = (teacher: UserProfile) => {
    if (effectiveReadOnly) {
      showToast('warning', 'Akses Ditolak', 'Mode Lihat Saja (Read-Only) tidak dapat melepaskan ikatan HP.');
      return;
    }
    setResetDeviceTeacher(teacher);
    setResetDeviceReason('');
    setIsResetDeviceModalOpen(true);
  };

  const handleConfirmResetDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetDeviceTeacher || effectiveReadOnly || isResettingDevice) return;

    const cleanReason = resetDeviceReason.trim();
    if (cleanReason.length < 5) {
      showToast('error', 'Alasan Wajib Diisi', 'Masukkan alasan reset perangkat minimal 5 karakter untuk jejak audit.');
      return;
    }

    setIsResettingDevice(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      await provider.resetDevice(resetDeviceTeacher.id, token, cleanReason);

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'RESET_DEVICE',
        targetEntity: 'Device_Binding',
        newValue: JSON.stringify({
          device_unbound: true,
          target_user_id: resetDeviceTeacher.id,
          reason: cleanReason,
        }),
        reason: `Reset ikatan HP untuk ${resetDeviceTeacher.full_name}: ${cleanReason}`,
      });

      await loadDeviceOverview();
      setIsResetDeviceModalOpen(false);
      setResetDeviceTeacher(null);
      setResetDeviceReason('');
      showToast(
        'success',
        'Reset Perangkat Berhasil!',
        `Ikatan HP untuk ${resetDeviceTeacher.full_name} dilepas dan sesi lama dihentikan.`
      );
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleConfirmResetDevice', 'Gagal Melepas Ikatan Perangkat');
    } finally {
      setIsResettingDevice(false);
    }
  };

  const handleToggleStatus = async (teacher: UserProfile) => {
    if (effectiveReadOnly) {
      showToast('warning', 'Akses Ditolak', 'Mode Lihat Saja (Read-Only) tidak dapat menguji/mengubah status akun.');
      return;
    }
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      await provider.toggleUserStatus(teacher.id, token);

      const updated = teachers.map((t) =>
        t.id === teacher.id ? { ...t, is_active: !t.is_active } : t
      );
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'TOGGLE_USER_STATUS',
        targetEntity: 'Users',
        oldValue: JSON.stringify({ is_active: teacher.is_active }),
        newValue: JSON.stringify({ is_active: !teacher.is_active }),
        reason: `Mengubah status keaktifan akun ${teacher.full_name}`,
      });

      showToast('info', 'Status Akun Diperbarui', `${teacher.full_name} kini ${!teacher.is_active ? 'Aktif' : 'Non-Aktif'}.`);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleToggleStatus', 'Gagal Mengubah Status Keaktifan Akun');
    }
  };

  const handleDeleteTeacher = async () => {
    if (effectiveReadOnly || !selectedTeacher) return;

    setIsDeletingUser(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      await provider.deleteUser(selectedTeacher.id, token);

      const updated = teachers.filter((t) => t.id !== selectedTeacher.id);
      onTeachersChange(updated);
      try {
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to cache teachers to localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('smart_absensi_teachers_updated'));

      await AuditLogger.log({
        actorId: user?.id || 'op_1',
        actorRole: user?.role || 'ADMIN',
        actionType: 'DELETE_USER',
        targetEntity: 'Users',
        oldValue: JSON.stringify(selectedTeacher),
        reason: `Penghapusan akun ${selectedTeacher.role} oleh Admin Website: ${selectedTeacher.full_name}`,
      });

      showToast('success', 'Pengguna Berhasil Dihapus!', `Akun ${selectedTeacher.full_name} telah dihapus.`);
      setIsDeleteModalOpen(false);
      setSelectedTeacher(null);
    } catch (err: unknown) {
      handleAppError(err, 'TeacherManagementTable.handleDeleteTeacher', 'Gagal Menghapus Pengguna');
    } finally {
      setIsDeletingUser(false);
    }
  };

  return (
    <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-card space-y-4">
      {/* Data Sync Status Badge & Warning Banner */}
      {syncStatus === 'ERROR_FALLBACK' && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center justify-between text-xs text-red-800 font-bold">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping shrink-0" />
            <span>⚠️ <strong>ERROR_FALLBACK</strong>: Gagal terhubung ke database Supabase Cloud. Menampilkan data simulasi lokal (offline fallback).</span>
          </div>
          <span className="px-2 py-0.5 bg-red-200/80 text-red-900 rounded-full font-mono text-[10px] shrink-0">DATA_DUMMY_FALLBACK</span>
        </div>
      )}

      {syncStatus === 'OFFLINE_CACHE' && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-between text-xs text-amber-900 font-bold">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
            <span>📦 <strong>OFFLINE_CACHE</strong>: Menampilkan data pengguna dari cache lokal browser (localStorage). Menyambungkan ke Supabase...</span>
          </div>
          <span className="px-2 py-0.5 bg-amber-200/80 text-amber-950 rounded-full font-mono text-[10px] shrink-0">OFFLINE_CACHE</span>
        </div>
      )}

      {syncStatus === 'LIVE_SERVER' && (
        <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center justify-between text-xs text-emerald-900 font-bold">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
            <span>🟢 <strong>LIVE_SERVER</strong>: Data pengguna tersinkronisasi 100% secara real-time dari Supabase Cloud PostgreSQL.</span>
          </div>
          <span className="px-2 py-0.5 bg-emerald-200/80 text-emerald-950 rounded-full font-mono text-[10px] shrink-0">ONLINE_CLOUD</span>
        </div>
      )}

      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-slate-900 text-sm">Direktori Master Data Pengguna & Guru</h3>
            {effectiveReadOnly && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                👁️ Mode Lihat (Kepala Sekolah)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">{filteredTeachers.length} pengguna terdaftar</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSyncAllPoints}
            disabled={isSyncingPoints}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold text-xs shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            title="Sinkronisasikan seluruh riwayat absensi ke buku besar poin guru (aman & hemat egress)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPoints ? 'animate-spin' : ''}`} />
            <span>{isSyncingPoints ? 'Menyinkronkan Poin...' : 'Sinkron Poin Guru'}</span>
          </button>

          {!effectiveReadOnly && (
            <>
              <button
                type="button"
                onClick={() => {
                  setExcludeSelfOnGlobalReset(false);
                  setIsGlobalResetPinOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-11 sm:min-h-0 rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 border border-amber-300 font-extrabold text-xs shadow-xs transition-all"
                title="Reset PIN semua pengguna aktif menjadi 123456 dan wajibkan membuat PIN baru saat masuk"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Reset Global → 123456</span>
              </button>
              <Button variant="primary" onClick={handleOpenAddModal}>
                + Tambah Pengguna Baru
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Input
          placeholder="Cari Nama, NPP, atau WA..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />

        <div className="flex gap-1.5 items-center">
          {(['ALL', 'GURU', 'KEPSEK', 'ADMIN'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setFilterRole(r)}
              className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                filterRole === r
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {r === 'ADMIN' ? 'ADMIN WEBSITE' : r}
            </button>
          ))}
        </div>
      </div>

      {/* ── MOBILE CARD VIEW (<640px) for Infinix Note 8 & Smartphone Viewports ── */}
      <div className="block sm:hidden space-y-3">
        {filteredTeachers.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500 font-bold">
            Tidak ada pengguna terdaftar yang sesuai pencarian.
          </div>
        ) : (
          filteredTeachers.map((t) => {
            const comm =
              teacherCommitteeMap[t.id] ||
              (t.nip ? teacherCommitteeMap[`npp_${t.nip}`] : undefined) ||
              (t.full_name ? teacherCommitteeMap[`name_${t.full_name.trim().toLowerCase()}`] : undefined);
            return (
              <div key={t.id} className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
                {/* Header: Avatar, Name, NPP & Active Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden border border-slate-200 shadow-2xs">
                      {t.avatar_url ? (
                        <img src={t.avatar_url} alt={t.full_name} className="w-full h-full object-cover" />
                      ) : (
                        t.full_name.charAt(0)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900 text-xs sm:text-sm truncate">{t.full_name}</p>
                      <p className="text-[10px] font-mono text-slate-500">NPP: {t.nip || '-'}</p>
                    </div>
                  </div>

                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-black shrink-0 ${
                    t.is_active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                  }`}>
                    {t.is_active ? 'Aktif' : 'Non-Aktif'}
                  </span>
                </div>

                {/* Body: Role & Position */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-100 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className={`inline-block px-2 py-0.5 rounded-md text-[9px] font-black ${
                        t.role === 'KEPSEK' ? 'bg-amber-100 text-amber-800' : t.role === 'ADMIN' || t.role === 'OPERATOR' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {t.role === 'ADMIN' || t.role === 'OPERATOR' ? 'ADMIN WEBSITE' : t.role}
                      </span>
                      {comm && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black bg-indigo-50 text-indigo-900 border border-indigo-200/80">
                          <Award className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
                          <span>{comm.label}</span>
                        </span>
                      )}
                      {t.teaching_assignment && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                          <BookOpen className="w-2.5 h-2.5 text-teal-700 shrink-0" />
                          <span className="truncate max-w-37.5">
                            {Array.isArray(t.teaching_assignment) ? t.teaching_assignment.join(', ') : t.teaching_assignment}
                          </span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-slate-600 truncate">{t.position || 'Tenaga Pendidik'}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-slate-500 shrink-0">
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{t.phone_number || '-'}</span>
                  </span>
                </div>

              {/* Mobile Bound Device Info */}
              {(() => {
                const dev = deviceOverviewMap[t.id];
                const hasBound = Boolean(dev?.device_name || dev?.bound_at || dev?.device_uuid_preview);
                const resetCount = dev?.reset_count_30d || 0;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold truncate max-w-[70%]">
                      <Smartphone className={`w-3.5 h-3.5 shrink-0 ${hasBound ? 'text-emerald-600' : 'text-slate-400'}`} />
                      <span className="truncate">
                        {hasBound
                          ? `${dev?.device_name || 'HP Terdaftar'} (${formatDevicePlatformLabel(dev?.device_platform)})`
                          : 'Belum ada HP terdaftar'}
                      </span>
                    </span>
                    {resetCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[10px] shrink-0">
                        <ShieldAlert className="w-3 h-3 shrink-0" />
                        <span>Reset 30h: {resetCount}x</span>
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Point Discipline Badge & History Trigger */}
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                <span className="text-[10px] font-bold text-slate-500">Poin Disiplin:</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTeacherForPoints(t);
                    setIsPointHistoryModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 min-h-9 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-black text-[11px] transition-all active:scale-95 shadow-2xs cursor-pointer"
                  title="Lihat riwayat perolehan poin guru ini"
                >
                  <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{teacherPointsMap[t.id] ?? 0} Poin</span>
                  <span className="text-[9.5px] text-amber-700 font-bold underline ml-0.5">Riwayat</span>
                </button>
              </div>

              {/* Action Buttons Grid (Touch-friendly 44px min-target) */}
              {!effectiveReadOnly ? (
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(t)}
                    className="min-h-11 py-2 px-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-extrabold text-[11px] rounded-xl border border-emerald-200 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenPhotoModal(t)}
                    className="min-h-11 py-2 px-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 font-extrabold text-[11px] rounded-xl border border-purple-200 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                    <span>Foto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacher(t);
                      setNewPin('123456');
                      setShowResetPin(false);
                      setIsResetPinOpen(true);
                    }}
                    className="min-h-11 py-2 px-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 font-extrabold text-[11px] rounded-xl border border-amber-200 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>PIN</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenResetDeviceModal(t)}
                    className="min-h-11 py-2 px-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-extrabold text-[11px] rounded-xl border border-blue-200 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>Reset HP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(t)}
                    className={`min-h-11 py-2 px-2 font-extrabold text-[11px] rounded-xl border transition-colors flex items-center justify-center gap-1.5 active:scale-95 col-span-3 cursor-pointer ${
                      t.is_active ? 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {t.is_active ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <Unlock className="w-3.5 h-3.5 shrink-0" />}
                    <span>{t.is_active ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacher(t);
                      setIsDeleteModalOpen(true);
                    }}
                    className="min-h-11 py-2 px-1.5 bg-red-50 hover:bg-red-100 text-red-700 font-extrabold text-[11px] rounded-xl border border-red-200 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Hapus</span>
                  </button>
                </div>
              ) : (
                <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacherForPoints(t);
                      setIsPointHistoryModalOpen(true);
                    }}
                    className="min-h-11 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 font-extrabold text-[11px] rounded-xl border border-amber-200 transition-colors shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Riwayat Poin</span>
                  </button>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>Akses Lihat (Read-Only)</span>
                  </span>
                </div>
              )}
            </div>
          );
        })
      )}
      </div>

      {/* ── DESKTOP DATA TABLE (>=640px) ────────────────────────────────── */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
            <tr>
              <th className="p-3">Nama & NPP</th>
              <th className="p-3">Role & Jabatan</th>
              <th className="p-3">Perangkat HP (1 Akun = 1 HP)</th>
              <th className="p-3">Kontak WA</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-center">Poin Disiplin</th>
              <th className="p-3 text-right">{effectiveReadOnly ? 'Akses' : 'Aksi Admin Website'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredTeachers.map((t) => {
              const comm =
                teacherCommitteeMap[t.id] ||
                (t.nip ? teacherCommitteeMap[`npp_${t.nip}`] : undefined) ||
                (t.full_name ? teacherCommitteeMap[`name_${t.full_name.trim().toLowerCase()}`] : undefined);
              return (
                <tr key={t.id} className="hover:bg-slate-50/50">
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden border border-slate-200 shadow-2xs">
                        {t.avatar_url ? (
                          <img src={t.avatar_url} alt={t.full_name} className="w-full h-full object-cover" />
                        ) : (
                          t.full_name.charAt(0)
                        )}
                      </div>
                      <div>
                        <p className="font-bold text-slate-900">{t.full_name}</p>
                        <p className="text-[10px] text-slate-400">NPP: {t.nip || '-'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        t.role === 'KEPSEK' ? 'bg-amber-100 text-amber-800' : t.role === 'ADMIN' || t.role === 'OPERATOR' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {t.role === 'ADMIN' || t.role === 'OPERATOR' ? 'ADMIN WEBSITE' : t.role}
                      </span>
                      {comm && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9.5px] font-black bg-indigo-50 text-indigo-900 border border-indigo-200/80">
                          <Award className="w-3 h-3 text-indigo-600 shrink-0" />
                          <span>{comm.label}</span>
                        </span>
                      )}
                      {t.teaching_assignment && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9.5px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                          <BookOpen className="w-3 h-3 text-teal-700 shrink-0" />
                          <span>{Array.isArray(t.teaching_assignment) ? t.teaching_assignment.join(', ') : t.teaching_assignment}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">{t.position}</p>
                  </td>
                <td className="p-3">
                  {(() => {
                    const dev = deviceOverviewMap[t.id];
                    const hasBound = Boolean(dev?.device_name || dev?.bound_at || dev?.device_uuid_preview);
                    const resetCount = dev?.reset_count_30d || 0;
                    const lastActive = dev?.last_used_at || dev?.bound_at;
                    const lastActiveStr = lastActive
                      ? new Date(lastActive).toLocaleDateString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          day: '2-digit',
                          month: 'short',
                        })
                      : null;
                    return (
                      <div className="space-y-1 max-w-48">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                          <Smartphone className={`w-3.5 h-3.5 shrink-0 ${hasBound ? 'text-emerald-600' : 'text-slate-400'}`} />
                          <span className="truncate">
                            {hasBound ? dev?.device_name || 'HP Terdaftar' : 'Belum Terikat'}
                          </span>
                        </div>
                        {hasBound && (
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span>{formatDevicePlatformLabel(dev?.device_platform)}</span>
                            {lastActiveStr && <span>• Aktif {lastActiveStr}</span>}
                          </div>
                        )}
                        {resetCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                            <ShieldAlert className="w-3 h-3 shrink-0" />
                            <span>Reset 30h: {resetCount}x</span>
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </td>
                <td className="p-3 text-slate-600 font-medium">{t.phone_number}</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    t.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                  }`}>
                    {t.is_active ? 'Aktif' : 'Non-Aktif'}
                  </span>
                </td>
                <td className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacherForPoints(t);
                      setIsPointHistoryModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-black text-xs transition-all active:scale-95 cursor-pointer shadow-2xs"
                    title="Klik untuk melihat riwayat rincian poin guru ini"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{teacherPointsMap[t.id] ?? 0} Poin</span>
                  </button>
                </td>
                <td className="p-3 text-right">
                  {!effectiveReadOnly ? (
                    <div className="gap-1.5 inline-flex flex-wrap justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeacherForPoints(t);
                          setIsPointHistoryModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 text-amber-900 hover:bg-amber-100 font-bold rounded-lg transition-colors border border-amber-200 cursor-pointer"
                        title="Lihat riwayat perolehan poin"
                      >
                        <Star className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Poin</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPhotoModal(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        <span>Foto</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeacher(t);
                          setNewPin('123456');
                          setShowResetPin(false);
                          setIsResetPinOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        <span>PIN</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenResetDeviceModal(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                        <span>Reset HP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(t)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-bold rounded-lg transition-colors cursor-pointer ${
                          t.is_active ? 'bg-amber-50 text-amber-700 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {t.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeacher(t);
                          setIsDeleteModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeacherForPoints(t);
                          setIsPointHistoryModalOpen(true);
                        }}
                        className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold rounded-lg transition-colors border border-amber-200 cursor-pointer shadow-2xs"
                        title="Lihat riwayat perolehan poin"
                      >
                        ⭐ Riwayat Poin
                      </button>
                      <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                        👁️ Read-Only
                      </span>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
          </tbody>
        </table>
      </div>

      {/* Add User Modal */}
      <Modal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} title="➕ Pendaftaran Pengguna / Guru Baru">
        <form onSubmit={handleAddTeacher} className="space-y-3">
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs space-y-1">
            <p className="font-bold flex items-center gap-1">
              <span>🔑</span> PIN Awal Pengguna: <code className="bg-blue-100 px-1.5 py-0.5 rounded font-mono text-blue-800 font-extrabold">123456</code>
            </p>
            <p className="text-[11px] text-blue-700">
              Pengguna baru akan secara otomatis diminta membuat PIN 6-digit rahasia mereka sendiri saat pertama kali login.
            </p>
          </div>

          {/* Avatar Upload Section for New User */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center font-black text-sm shrink-0 overflow-hidden border-2 border-emerald-500 shadow-xs">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Foto Profil Guru" className="w-full h-full object-cover" />
                ) : (
                  fullName.charAt(0) || '📷'
                )}
              </div>
              <div>
                <p className="font-bold text-xs text-slate-900">Foto Profil Guru (Opsional)</p>
                <p className="text-[10px] text-slate-500">Auto Crop 1:1 WebP (Max 10MB)</p>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl(null)}
                    className="text-[10px] text-red-600 hover:underline font-bold mt-0.5 cursor-pointer"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>
            </div>

            <label className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl cursor-pointer transition-all shadow-2xs shrink-0 flex items-center gap-1.5">
              {isUploadingAvatar ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                  <span>Mengompresi ke WebP...</span>
                </>
              ) : (
                '📷 Unggah Foto'
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarFileChange}
                className="hidden"
                disabled={isUploadingAvatar}
              />
            </label>
          </div>

          <Input label="Nama Lengkap & Gelar" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          <Input label="NPP / Nomor Pegawai (Opsional)" value={nip} onChange={(e) => setNip(e.target.value)} />
          <Input label="Nomor WhatsApp" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          <Input label="Jabatan / Posisi" value={position} onChange={(e) => setPosition(e.target.value)} required />

          {/* Selector Mata Pelajaran yang Diampu (Dropdown + Pilihan Cepat) */}
          <div className="space-y-2 p-3 bg-slate-50/80 rounded-xl border border-slate-200/80">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Mata Pelajaran yang Diampu (Opsional)
              </label>
              {teachingAssignment && (
                <button
                  type="button"
                  onClick={() => setTeachingAssignment('')}
                  className="text-[10px] font-semibold text-rose-600 hover:text-rose-700 transition-colors"
                >
                  ✕ Kosongkan Mapel
                </button>
              )}
            </div>

            <select
              value={
                OFFICIAL_SCHOOL_SUBJECTS.some((s) => s.label === teachingAssignment || s.code === teachingAssignment)
                  ? (OFFICIAL_SCHOOL_SUBJECTS.find((s) => s.label === teachingAssignment || s.code === teachingAssignment)?.label || '')
                  : teachingAssignment ? 'CUSTOM' : ''
              }
              onChange={(e) => {
                const selected = e.target.value;
                if (selected === 'CUSTOM') {
                  // user will type in custom input
                } else {
                  setTeachingAssignment(selected);
                }
              }}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="">-- Pilih Mata Pelajaran (Opsional) --</option>
              {OFFICIAL_SCHOOL_SUBJECTS.map((subj) => (
                <option key={subj.code} value={subj.label}>
                  {subj.label}
                </option>
              ))}
              <option value="CUSTOM">Lainnya / Kustom (Ketik Manual)...</option>
            </select>

            {/* Field Input Kustom jika bukan dari 12 mapel resmi */}
            {(!OFFICIAL_SCHOOL_SUBJECTS.some((s) => s.label === teachingAssignment) && teachingAssignment !== '') && (
              <Input
                label="Ketik Nama Mata Pelajaran Kustom"
                value={teachingAssignment}
                onChange={(e) => setTeachingAssignment(e.target.value)}
                placeholder="Contoh: Robotik, Seni Musik..."
              />
            )}

            {/* Quick-Pick Pill Badges untuk 12 Mapel Resmi */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-bold text-slate-600">Pilihan Cepat Mapel:</span>
                <span className="text-[9.5px] text-slate-600 font-medium">Klik untuk memilih</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5">
                {OFFICIAL_SCHOOL_SUBJECTS.map((s) => {
                  const items = teachingAssignment.split(',').map((x) => x.trim()).filter(Boolean);
                  const isSelected = items.some(
                    (x) =>
                      x.toLowerCase() === s.label.toLowerCase() ||
                      x.toLowerCase() === s.code.toLowerCase() ||
                      x.toLowerCase() === s.name.toLowerCase()
                  );
                  return (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          const remaining = items.filter(
                            (x) =>
                              x.toLowerCase() !== s.label.toLowerCase() &&
                              x.toLowerCase() !== s.code.toLowerCase() &&
                              x.toLowerCase() !== s.name.toLowerCase()
                          );
                          setTeachingAssignment(remaining.join(', '));
                        } else {
                          if (items.length === 0) {
                            setTeachingAssignment(s.label);
                          } else {
                            setTeachingAssignment([...items, s.label].join(', '));
                          }
                        }
                      }}
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition-all ${
                        isSelected
                          ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300'
                      }`}
                    >
                      {isSelected ? '✓ ' : ''}{s.code}
                    </button>
                  );
                })}
              </div>
            </div>

            {teachingAssignment && (
              <div className="flex items-center gap-1.5 pt-1 text-[11px] text-teal-800 font-bold bg-teal-50/80 px-2 py-1 rounded-lg border border-teal-200">
                <span>📖</span>
                <span className="truncate">Terpilih: {teachingAssignment}</span>
              </div>
            )}

            <p className="text-[10px] text-slate-600">
              Mata pelajaran otomatis disinkronkan saat membuat jadwal pelajaran atau pembuatan soal ujian guru ini.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">SK Panitia Ujian (SK Kepala Sekolah)</label>
            <select
              value={committeeRole}
              onChange={(e) => setCommitteeRole(e.target.value as CommitteeRole | 'NONE')}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="NONE">- Tidak Ada SK Kepanitiaan -</option>
              <option value="PENANGGUNG_JAWAB">Penanggung Jawab Ujian</option>
              <option value="KETUA">Ketua Panitia Ujian</option>
              <option value="SEKRETARIS">Sekretaris Panitia Ujian</option>
              <option value="BENDAHARA">Bendahara Panitia Ujian</option>
              <option value="ANGGOTA">Anggota Panitia Ujian</option>
            </select>
            <p className="text-[10px] text-slate-500">
              Penugasan kepanitiaan ujian ASTS/ASAS berdasarkan Surat Keputusan (SK) Kepala Sekolah. Menentukan hak akses panel jadwal ujian dan kartu tugas pada beranda guru.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Role Pengguna</label>
            <div className="grid grid-cols-3 gap-2">
              {(['GURU', 'KEPSEK', 'ADMIN'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                    role === r ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {r === 'ADMIN' ? 'ADMIN WEBSITE' : r}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <Button type="button" variant="secondary" className="w-1/2" onClick={() => setIsAddModalOpen(false)} disabled={isSubmittingAdd || isUploadingAvatar}>Batal</Button>
            <Button type="submit" variant="primary" className="w-1/2" isLoading={isSubmittingAdd} disabled={isSubmittingAdd || isUploadingAvatar}>Simpan Akun</Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} title="✏️ Edit Data Master Pengguna / Guru">
        <form onSubmit={handleEditTeacherSubmit} className="space-y-3">
          {/* Avatar Upload Section */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center font-black text-sm shrink-0 overflow-hidden border-2 border-emerald-500 shadow-xs">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Foto Profil Guru" className="w-full h-full object-cover" />
                ) : (
                  fullName.charAt(0) || '📷'
                )}
              </div>
              <div>
                <p className="font-bold text-xs text-slate-900">Foto Profil Guru</p>
                <p className="text-[10px] text-slate-500">Format: JPG, PNG, WebP (Max 5MB)</p>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl(null)}
                    className="text-[10px] text-red-600 hover:underline font-bold mt-0.5 cursor-pointer"
                  >
                    Hapus Foto Profil
                  </button>
                )}
              </div>
            </div>

            <label className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl cursor-pointer transition-all shadow-2xs shrink-0 flex items-center gap-1.5">
              {isUploadingAvatar ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                  <span>Mengompresi ke WebP...</span>
                </>
              ) : (
                '📷 Ganti Foto'
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarFileChange}
                className="hidden"
                disabled={isUploadingAvatar}
              />
            </label>
          </div>

          <Input label="Nama Lengkap & Gelar" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          <Input label="NPP / Nomor Pegawai (Opsional)" value={nip} onChange={(e) => setNip(e.target.value)} />
          <Input label="Nomor WhatsApp" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          <Input label="Jabatan / Posisi" value={position} onChange={(e) => setPosition(e.target.value)} required />

          {/* Selector Mata Pelajaran yang Diampu (Dropdown + Pilihan Cepat) */}
          <div className="space-y-2 p-3 bg-slate-50/80 rounded-xl border border-slate-200/80">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Mata Pelajaran yang Diampu (Opsional)
              </label>
              {teachingAssignment && (
                <button
                  type="button"
                  onClick={() => setTeachingAssignment('')}
                  className="text-[10px] font-semibold text-rose-600 hover:text-rose-700 transition-colors"
                >
                  ✕ Kosongkan Mapel
                </button>
              )}
            </div>

            <select
              value={
                OFFICIAL_SCHOOL_SUBJECTS.some((s) => s.label === teachingAssignment || s.code === teachingAssignment)
                  ? (OFFICIAL_SCHOOL_SUBJECTS.find((s) => s.label === teachingAssignment || s.code === teachingAssignment)?.label || '')
                  : teachingAssignment ? 'CUSTOM' : ''
              }
              onChange={(e) => {
                const selected = e.target.value;
                if (selected === 'CUSTOM') {
                  // user will type in custom input
                } else {
                  setTeachingAssignment(selected);
                }
              }}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="">-- Pilih Mata Pelajaran (Opsional) --</option>
              {OFFICIAL_SCHOOL_SUBJECTS.map((subj) => (
                <option key={subj.code} value={subj.label}>
                  {subj.label}
                </option>
              ))}
              <option value="CUSTOM">Lainnya / Kustom (Ketik Manual)...</option>
            </select>

            {/* Field Input Kustom jika bukan dari 12 mapel resmi */}
            {(!OFFICIAL_SCHOOL_SUBJECTS.some((s) => s.label === teachingAssignment) && teachingAssignment !== '') && (
              <Input
                label="Ketik Nama Mata Pelajaran Kustom"
                value={teachingAssignment}
                onChange={(e) => setTeachingAssignment(e.target.value)}
                placeholder="Contoh: Robotik, Seni Musik..."
              />
            )}

            {/* Quick-Pick Pill Badges untuk 12 Mapel Resmi */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-bold text-slate-600">Pilihan Cepat Mapel:</span>
                <span className="text-[9.5px] text-slate-600 font-medium">Klik untuk memilih</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-0.5">
                {OFFICIAL_SCHOOL_SUBJECTS.map((s) => {
                  const items = teachingAssignment.split(',').map((x) => x.trim()).filter(Boolean);
                  const isSelected = items.some(
                    (x) =>
                      x.toLowerCase() === s.label.toLowerCase() ||
                      x.toLowerCase() === s.code.toLowerCase() ||
                      x.toLowerCase() === s.name.toLowerCase()
                  );
                  return (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          const remaining = items.filter(
                            (x) =>
                              x.toLowerCase() !== s.label.toLowerCase() &&
                              x.toLowerCase() !== s.code.toLowerCase() &&
                              x.toLowerCase() !== s.name.toLowerCase()
                          );
                          setTeachingAssignment(remaining.join(', '));
                        } else {
                          if (items.length === 0) {
                            setTeachingAssignment(s.label);
                          } else {
                            setTeachingAssignment([...items, s.label].join(', '));
                          }
                        }
                      }}
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition-all ${
                        isSelected
                          ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300'
                      }`}
                    >
                      {isSelected ? '✓ ' : ''}{s.code}
                    </button>
                  );
                })}
              </div>
            </div>

            {teachingAssignment && (
              <div className="flex items-center gap-1.5 pt-1 text-[11px] text-teal-800 font-bold bg-teal-50/80 px-2 py-1 rounded-lg border border-teal-200">
                <span>📖</span>
                <span className="truncate">Terpilih: {teachingAssignment}</span>
              </div>
            )}

            <p className="text-[10px] text-slate-600">
              Mata pelajaran otomatis disinkronkan saat membuat jadwal pelajaran atau pembuatan soal ujian guru ini.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">SK Panitia Ujian (SK Kepala Sekolah)</label>
            <select
              value={committeeRole}
              onChange={(e) => setCommitteeRole(e.target.value as CommitteeRole | 'NONE')}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="NONE">- Tidak Ada SK Kepanitiaan -</option>
              <option value="PENANGGUNG_JAWAB">Penanggung Jawab Ujian</option>
              <option value="KETUA">Ketua Panitia Ujian</option>
              <option value="SEKRETARIS">Sekretaris Panitia Ujian</option>
              <option value="BENDAHARA">Bendahara Panitia Ujian</option>
              <option value="ANGGOTA">Anggota Panitia Ujian</option>
            </select>
            <p className="text-[10px] text-slate-500">
              Penugasan kepanitiaan ujian ASTS/ASAS berdasarkan Surat Keputusan (SK) Kepala Sekolah. Menentukan hak akses panel jadwal ujian dan kartu tugas pada beranda guru.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Role Pengguna</label>
            <div className="grid grid-cols-3 gap-2">
              {(['GURU', 'KEPSEK', 'ADMIN'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                    role === r ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {r === 'ADMIN' ? 'ADMIN WEBSITE' : r}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <Button type="button" variant="secondary" className="w-1/2" onClick={() => setIsEditModalOpen(false)} disabled={isSubmittingEdit || isUploadingAvatar}>Batal</Button>
            <Button type="submit" variant="primary" className="w-1/2" isLoading={isSubmittingEdit} disabled={isSubmittingEdit || isUploadingAvatar}>Simpan Perubahan</Button>
          </div>
        </form>
      </Modal>

      {/* Reset PIN Modal */}
      <Modal
        isOpen={isResetPinOpen}
        onClose={() => {
          setIsResetPinOpen(false);
          setNewPin('123456');
          setShowResetPin(false);
        }}
        title="🔑 Reset PIN 6-Digit"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
            <p>
              Atur PIN sementara 6-digit untuk <span className="font-bold text-slate-900">{selectedTeacher?.full_name}</span>.
            </p>
            <p className="text-[11px] text-amber-800">
              Setelah berhasil masuk memakai PIN ini (default <code className="font-mono font-bold bg-amber-100 px-1 rounded">123456</code>), pengguna langsung diarahkan membuat PIN baru.
            </p>
          </div>
          <div className="space-y-2">
            <Input
              label="PIN 6-Digit Sementara"
              type={showResetPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Default: 123456"
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowResetPin((prev) => !prev)}
                  className="text-slate-500 hover:text-slate-700 p-1 rounded-md transition-colors"
                  aria-label={showResetPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                >
                  {showResetPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>PIN default standar: 123456</span>
              <button
                type="button"
                onClick={() => setNewPin('123456')}
                className="font-bold text-amber-700 hover:text-amber-800 underline underline-offset-2"
              >
                Gunakan 123456
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="w-1/2"
              onClick={() => {
                setIsResetPinOpen(false);
                setNewPin('123456');
                setShowResetPin(false);
              }}
              disabled={isResettingPin}
            >
              Batal
            </Button>
            <Button variant="primary" className="w-1/2" onClick={handleResetPin} isLoading={isResettingPin} disabled={isResettingPin || newPin.length !== 6}>
              Simpan PIN Baru
            </Button>
          </div>
        </div>
      </Modal>

      {/* Global Reset PIN to 123456 Modal */}
      <Modal
        isOpen={isGlobalResetPinOpen}
        onClose={() => !isResettingGlobalPins && setIsGlobalResetPinOpen(false)}
        title="🔑 Reset PIN Global → 123456"
      >
        <div className="space-y-4">
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-950 space-y-2">
            <p className="font-bold text-sm">Samakan PIN awal semua pengguna ke <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono font-extrabold">123456</code>?</p>
            <ul className="text-xs space-y-1.5 text-amber-900 list-disc pl-4">
              <li>Seluruh akun aktif akan menggunakan PIN sementara <code className="font-mono font-bold">123456</code>.</li>
              <li>Akun guru/staf yang sempat terkunci karena salah ketik PIN akan langsung dibuka kembali.</li>
              <li>Begitu berhasil masuk dengan <code className="font-mono font-bold">123456</code>, aplikasi langsung mengarahkan pengguna untuk membuat PIN rahasia pribadi mereka sendiri.</li>
            </ul>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs text-slate-700">
            <input
              type="checkbox"
              checked={excludeSelfOnGlobalReset}
              onChange={(e) => setExcludeSelfOnGlobalReset(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
            />
            <span>
              <strong className="text-slate-900 block">Pertahankan PIN akun saya sendiri</strong>
              Centang jika Anda ingin PIN Admin Anda saat ini tidak ikut diubah menjadi 123456.
            </span>
          </label>

          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="w-1/2"
              onClick={() => setIsGlobalResetPinOpen(false)}
              disabled={isResettingGlobalPins}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              className="w-1/2"
              onClick={handleGlobalResetPinsToDefault}
              isLoading={isResettingGlobalPins}
              disabled={isResettingGlobalPins}
            >
              Reset Semua ke 123456
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)} title="🗑️ Konfirmasi Hapus Pengguna">
        {selectedTeacher && (
          <div className="space-y-4">
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-red-800 space-y-2">
              <p className="font-bold text-sm">Apakah Anda yakin ingin menghapus akun ini?</p>
              <div className="text-xs space-y-1 bg-white p-3 rounded-xl border border-red-100 font-medium text-slate-700">
                <p><span className="font-bold">Nama:</span> {selectedTeacher.full_name}</p>
                <p><span className="font-bold">NPP:</span> {selectedTeacher.nip && !selectedTeacher.nip.startsWith('NIP_') ? selectedTeacher.nip : '-'}</p>
                <p><span className="font-bold">Role:</span> {selectedTeacher.role === 'ADMIN' ? 'ADMIN WEBSITE' : selectedTeacher.role}</p>
                <p><span className="font-bold">Jabatan:</span> {selectedTeacher.position}</p>
              </div>
              <p className="text-[11px] text-red-600 font-semibold pt-1">
                ⚠️ Pengguna ini akan dihapus dari daftar master dan tidak dapat melakukan absensi lagi.
              </p>
            </div>

            <div className="flex gap-2">
              <Button variant="secondary" className="w-1/2" onClick={() => setIsDeleteModalOpen(false)} disabled={isDeletingUser}>
                Batal
              </Button>
              <Button variant="danger" className="w-1/2" onClick={handleDeleteTeacher} isLoading={isDeletingUser} disabled={isDeletingUser}>
                Ya, Hapus Pengguna
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Teacher Photo Management Modal */}
      <Modal isOpen={isPhotoModalOpen} onClose={() => setIsPhotoModalOpen(false)} title="📷 Kelola Foto Profil Guru">
        {selectedTeacher && (
          <div className="space-y-4 text-xs text-slate-700">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
              <div className="w-24 h-24 rounded-full bg-slate-900 text-white flex items-center justify-center font-black text-2xl shrink-0 overflow-hidden border-4 border-emerald-500 shadow-md">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={selectedTeacher.full_name} className="w-full h-full object-cover" />
                ) : (
                  selectedTeacher.full_name.charAt(0) || '👤'
                )}
              </div>

              <div className="space-y-1 min-w-0 flex-1">
                <h4 className="font-extrabold text-slate-900 text-sm truncate">{selectedTeacher.full_name}</h4>
                <p className="text-[11px] font-mono text-slate-500">NPP: {selectedTeacher.nip || '-'}</p>
                <p className="text-[11px] font-semibold text-slate-600">{selectedTeacher.position || 'Tenaga Pendidik'}</p>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 pt-1">
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-md">
                    ✨ WebP 1:1 Auto-Crop (400x400)
                  </span>
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold rounded-md">
                    ⚡ Auto Sync All Devices
                  </span>
                </div>
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-1 text-blue-900">
              <p className="font-bold flex items-center gap-1">
                <span>💡</span> Pengubahan Foto Profil Real-Time:
              </p>
              <p className="text-[11px] leading-relaxed text-blue-800">
                Foto profil yang diunggah akan otomatis dikompresi menjadi format WebP hemat kuota (~20-30KB) dan langsung tersinkronisasi di tampilan HP Guru, Dashboard Kepsek, dan Laporan PDF.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <label className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-extrabold text-xs rounded-xl cursor-pointer transition-all shadow-2xs text-center flex items-center justify-center gap-1.5">
                {isUploadingAvatar ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                    <span>Mengompresi ke WebP...</span>
                  </>
                ) : (
                  <span>📷 Pilih & Kompresi Foto</span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                  disabled={isUploadingAvatar}
                />
              </label>

              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className="py-2.5 px-3 bg-red-50 hover:bg-red-100 text-red-700 font-extrabold text-xs rounded-xl border border-red-200 transition-all text-center active:scale-95"
                  disabled={isSavingPhoto || isUploadingAvatar}
                >
                  🗑️ Hapus Foto
                </button>
              )}
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <Button variant="secondary" className="w-1/2" onClick={() => setIsPhotoModalOpen(false)} disabled={isSavingPhoto || isUploadingAvatar}>
                Batal
              </Button>
              <Button
                variant="primary"
                className="w-1/2 bg-emerald-600 hover:bg-emerald-700 font-bold"
                onClick={handleSavePhotoDirectly}
                isLoading={isSavingPhoto}
                disabled={isSavingPhoto || isUploadingAvatar}
              >
                💾 Simpan Foto Profil
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Konfirmasi & Audit Reset Ikatan Perangkat HP (Infinix Note 8 100dvh Standard) */}
      <Modal
        isOpen={isResetDeviceModalOpen && Boolean(resetDeviceTeacher)}
        onClose={() => {
          if (!isResettingDevice) {
            setIsResetDeviceModalOpen(false);
            setResetDeviceTeacher(null);
            setResetDeviceReason('');
          }
        }}
        title="Reset Ikatan Perangkat HP"
        maxWidth="lg"
        mobileFullscreen
      >
        {resetDeviceTeacher && (() => {
          const boundInfo = deviceOverviewMap[resetDeviceTeacher.id];
          const resetCount = boundInfo?.reset_count_30d || 0;
          const quickReasons = [
            'Ganti HP baru',
            'Migrasi Chrome PWA ke APK SAGA',
            'HP hilang atau rusak',
            'Clear cache / ganti browser HP',
          ];

          return (
            <form onSubmit={handleConfirmResetDevice} className="flex flex-col h-full justify-between gap-4">
              <div className="space-y-4 text-xs sm:text-sm">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                      <SagaDeviceShieldIcon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h4 className="font-bold text-slate-900 truncate">{resetDeviceTeacher.full_name}</h4>
                      <p className="text-xs text-slate-600">NPP: {resetDeviceTeacher.nip || '-'}</p>
                    </div>
                    {resetCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold shrink-0">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>Reset 30h: {resetCount}x</span>
                      </span>
                    )}
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Perangkat Terikat Saat Ini:</span>
                      <span className="font-bold text-slate-900 text-right">
                        {boundInfo?.device_name || 'Belum ada metadata perangkat'}
                      </span>
                    </div>
                    {boundInfo?.device_platform && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Platform:</span>
                        <span className="font-semibold text-slate-800">
                          {formatDevicePlatformLabel(boundInfo.device_platform)}
                        </span>
                      </div>
                    )}
                    {boundInfo?.last_used_at && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Terakhir Aktif:</span>
                        <span className="font-semibold text-slate-800">
                          {new Date(boundInfo.last_used_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Setelah direset, seluruh sesi login pada HP lama milik guru tersebut akan <strong>otomatis keluar (force logout)</strong> dan ikatan baru hanya berlaku di HP pribadi yang digunakan berikutnya.
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Pilih Cepat atau Tulis Alasan Reset (Wajib Audit):
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {quickReasons.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => setResetDeviceReason(qr)}
                        className={`min-h-11 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          resetDeviceReason === qr
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {qr}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    maxLength={300}
                    value={resetDeviceReason}
                    onChange={(e) => setResetDeviceReason(e.target.value)}
                    placeholder="Contoh: Guru ganti HP baru setelah verifikasi langsung di ruang Tata Usaha..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                  <p className="text-[11px] text-slate-500">
                    Minimal 5 karakter. Aksi ini dicatat permanen atas nama Admin dan waktu WIB saat ini.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex gap-2.5 sticky bottom-0 bg-white pb-[max(8px,env(safe-area-inset-bottom))]">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1 min-h-12"
                  disabled={isResettingDevice}
                  onClick={() => {
                    setIsResetDeviceModalOpen(false);
                    setResetDeviceTeacher(null);
                    setResetDeviceReason('');
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1 min-h-12 bg-[#0D5C46] hover:bg-[#094736] font-bold"
                  isLoading={isResettingDevice}
                  disabled={isResettingDevice || resetDeviceReason.trim().length < 5}
                >
                  Lepas Ikatan &amp; Logout HP Lama
                </Button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Modal Riwayat Pendapatan Poin Transparan Guru */}
      {selectedTeacherForPoints && (
        <TeacherPointHistoryModal
          isOpen={isPointHistoryModalOpen}
          onClose={() => {
            setIsPointHistoryModalOpen(false);
            setSelectedTeacherForPoints(null);
          }}
          teacher={{
            ...selectedTeacherForPoints,
            totalPoints: teacherPointsMap[selectedTeacherForPoints.id] ?? 0,
          }}
          pointHistory={allPointLogs.filter((l) => l.user_id === selectedTeacherForPoints.id)}
        />
      )}
    </div>
  );
};
