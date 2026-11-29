import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import {
  formatShortTeacherName,
  type TeacherDisciplineLeaderboardResult,
} from '../../../utils/teacher-appreciation.utils';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';

export interface GuruTopRankWidgetProps {
  leaderboardResult: TeacherDisciplineLeaderboardResult;
  registeredTeachers?: UserProfile[];
  onOpenLeaderboard: () => void;
}

/**
 * Extracts up to two uppercase initials from a teacher display name, ignoring academic titles after commas.
 */
function getNameInitials(fullName: string): string {
  const baseName = fullName.split(',')[0]?.trim() || fullName.trim();
  const words = baseName.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].charAt(0).toUpperCase();
  return `${words[0].charAt(0)}${words[1].charAt(0)}`.toUpperCase();
}

export const GuruTopRankWidget: React.FC<GuruTopRankWidgetProps> = ({
  leaderboardResult,
  registeredTeachers = [],
  onOpenLeaderboard,
}) => {
  const [failedAvatarKeys, setFailedAvatarKeys] = useState<Record<string, boolean>>({});

  const teacherAvatarById = useMemo(() => {
    const map = new Map<string, string>();
    for (const teacher of registeredTeachers) {
      if (teacher?.id && teacher.avatar_url) {
        map.set(teacher.id, teacher.avatar_url);
      }
    }
    return map;
  }, [registeredTeachers]);

  const teacherRoleById = useMemo(() => {
    const map = new Map<string, UserProfile['role']>();
    for (const teacher of registeredTeachers) {
      if (teacher?.id) {
        map.set(teacher.id, teacher.role);
      }
    }
    return map;
  }, [registeredTeachers]);

  const topThree = useMemo(
    () => (leaderboardResult.leaderboard || []).slice(0, 3),
    [leaderboardResult.leaderboard]
  );

  const periodCaption =
    leaderboardResult.shortMonthName && leaderboardResult.year
      ? `${leaderboardResult.shortMonthName} ${leaderboardResult.year}`
      : leaderboardResult.periodLabel;

  const isLoading = leaderboardResult.dataStatus === 'LOADING' && topThree.length === 0;
  const isError = leaderboardResult.dataStatus === 'ERROR' && topThree.length === 0;

  return (
    <section
      aria-label="Peringkat Poin Kedisiplinan Top 3"
      className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-baseline gap-2">
          <h3 className="text-sm font-bold text-[#0F172A] truncate">
            Peringkat Poin Disiplin
          </h3>
          {periodCaption && (
            <span className="text-xs font-medium text-slate-500 shrink-0">
              {periodCaption}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="min-h-11 px-2 -mr-2 rounded-xl text-xs font-semibold text-[#0D5C46] hover:bg-slate-50 inline-flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer"
        >
          <span>Lihat Semua</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {isLoading ? (
        <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Memuat peringkat">
          {[1, 2, 3].map((slot) => (
            <div key={slot} className="px-4 py-3 flex items-center gap-3 animate-pulse">
              <div className="w-6 h-6 rounded-full bg-slate-100 shrink-0" />
              <div className="w-10 h-10 rounded-full bg-slate-100 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="h-3.5 w-36 bg-slate-100 rounded" />
              </div>
              <div className="h-3.5 w-14 bg-slate-100 rounded shrink-0" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="px-4 py-4 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Data peringkat sementara belum termuat.
          </p>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0F172A] shrink-0 transition-colors cursor-pointer"
          >
            Buka Peringkat
          </button>
        </div>
      ) : topThree.length === 0 ? (
        <div className="px-4 py-4 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Belum ada perolehan poin untuk periode {periodCaption}.
          </p>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0F172A] shrink-0 transition-colors cursor-pointer"
          >
            Detail
          </button>
        </div>
      ) : (
        <ol className="divide-y divide-slate-100">
          {topThree.map((teacher, index) => {
            const rankNumber = teacher.rank > 0 ? teacher.rank : index + 1;
            const displayName = formatShortTeacherName(teacher.name) || teacher.name;
            const resolvedAvatar = teacherAvatarById.get(teacher.id) || teacher.avatar_url || null;
            const resolvedRole = teacherRoleById.get(teacher.id) ?? 'GURU';
            const avatarCacheKey = `${teacher.id}:${resolvedAvatar ?? ''}`;
            const showPhoto = Boolean(resolvedAvatar) && !failedAvatarKeys[avatarCacheKey];
            const isFirstRank = rankNumber === 1;

            return (
              <li key={teacher.id}>
                <button
                  type="button"
                  onClick={onOpenLeaderboard}
                  className="w-full min-h-14 px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                      isFirstRank
                        ? 'bg-[#0D5C46] text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                    aria-label={`Peringkat ${rankNumber}`}
                  >
                    {rankNumber}
                  </span>

                  <div
                    className={`w-10 h-10 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold border ${
                      isFirstRank
                        ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                        : 'bg-slate-100 text-[#0F172A] border-slate-200'
                    }`}
                  >
                    {showPhoto && resolvedAvatar ? (
                      <img
                        src={resolvedAvatar}
                        alt={teacher.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        onError={() => {
                          setFailedAvatarKeys((prev) => ({
                            ...prev,
                            [avatarCacheKey]: true,
                          }));
                        }}
                      />
                    ) : (
                      <span aria-hidden="true">{getNameInitials(teacher.name)}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[#0F172A] truncate">
                      {displayName}
                    </span>
                    <VerifiedBadge role={resolvedRole} size="xs" className="shrink-0" />
                    {teacher.isCurrentUser && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#0D5C46] text-[11px] font-semibold shrink-0">
                        Anda
                      </span>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        isFirstRank ? 'text-[#0D5C46]' : 'text-[#0F172A]'
                      }`}
                    >
                      {teacher.totalPoints.toLocaleString('id-ID')}
                    </span>
                    <span className="text-xs font-medium text-slate-500 ml-1">
                      poin
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
