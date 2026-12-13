export type KeyboardPadMode = 'PG' | 'ESSAY';

export type KeyboardCorrectionAction =
  | { type: 'SELECT_OPTION'; option: string }
  | { type: 'SELECT_ESSAY_SCORE'; score: number }
  | { type: 'BACKSPACE' }
  | { type: 'PREV' }
  | { type: 'NEXT' }
  | { type: 'UNDO' }
  | { type: 'SAVE' }
  | null;

export interface KeyboardEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  targetTagName?: string;
  isContentEditable?: boolean;
}

/**
 * Memetakan penekanan tombol keyboard fisik menjadi aksi koreksi PG (A-D) atau Essay (0-4)
 * tanpa mengganggu saat pengguna sedang mengetik di kolom input/textarea/select.
 */
export function mapKeyboardEventToCorrectionAction(
  event: KeyboardEventLike,
  availableOptions: string[],
  padMode: KeyboardPadMode = 'PG',
  maxEssayItemScore: number = 4
): KeyboardCorrectionAction {
  const tag = String(event.targetTagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.isContentEditable) {
    return null;
  }

  const rawKey = String(event.key || '');
  if (!rawKey) return null;

  if ((event.ctrlKey || event.metaKey) && rawKey.toLowerCase() === 'z') {
    return { type: 'UNDO' };
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }

  if (padMode === 'ESSAY') {
    if (/^[0-9]$/.test(rawKey)) {
      const digit = Number(rawKey);
      if (digit >= 0 && digit <= Math.max(1, maxEssayItemScore)) {
        return { type: 'SELECT_ESSAY_SCORE', score: digit };
      }
      return null;
    }
  } else {
    const upper = rawKey.toUpperCase();
    if (availableOptions.includes(upper)) {
      return { type: 'SELECT_OPTION', option: upper };
    }
  }

  if (rawKey === 'Backspace' || rawKey === 'Delete') {
    return { type: 'BACKSPACE' };
  }

  if (rawKey === 'ArrowLeft' || rawKey === 'ArrowUp') {
    return { type: 'PREV' };
  }

  if (rawKey === 'ArrowRight' || rawKey === 'ArrowDown' || rawKey === ' ') {
    return { type: 'NEXT' };
  }

  if (rawKey === 'Enter') {
    return { type: 'SAVE' };
  }

  return null;
}

/**
 * Menentukan nomor soal fokus berikutnya setelah guru memilih huruf jawaban (A/B/C/D) atau skor essay.
 */
export function computeNextCursorAfterSelect(currentQuestion: number, totalQuestions: number): number {
  const total = Math.max(1, Math.floor(totalQuestions || 1));
  const current = Math.min(total, Math.max(1, Math.floor(currentQuestion || 1)));
  return Math.min(total, current + 1);
}

/**
 * Menghapus jawaban pada nomor aktif jika sudah terisi, atau mundur 1 nomor lalu menghapus
 * jawaban sebelumnya bila nomor aktif masih kosong (pola koreksi Backspace alami).
 */
export function computePrevCursorAfterBackspace(
  currentQuestion: number,
  hasCurrentAnswer: boolean
): { targetQuestion: number; nextCursor: number } {
  const current = Math.max(1, Math.floor(currentQuestion || 1));
  if (hasCurrentAnswer) {
    return { targetQuestion: current, nextCursor: current };
  }
  const prev = Math.max(1, current - 1);
  return { targetQuestion: prev, nextCursor: prev };
}

/**
 * Menghasilkan tombol angka koreksi cepat essay (menampilkan 1-4 beserta 0 dan skor maks jika > 4).
 */
export function computeEssayKeypadScores(maxScorePerItem: number): number[] {
  const maxVal = Math.max(1, Math.round(maxScorePerItem || 4));
  const base = [0, 1, 2, 3, 4].filter((v) => v <= maxVal);
  if (maxVal > 4) {
    base.push(maxVal);
  }
  return Array.from(new Set(base));
}

/**
 * Mengecek apakah seluruh butir soal PG (1..totalQuestions) sudah terisi.
 */
export function isAllPgQuestionsAnswered(
  totalQuestions: number,
  answers: Record<number, string>
): boolean {
  if (totalQuestions <= 0) return false;
  for (let q = 1; q <= totalQuestions; q++) {
    if (!answers[q] || !String(answers[q]).trim()) {
      return false;
    }
  }
  return true;
}
