export type KeyboardCorrectionAction =
  | { type: 'SELECT_OPTION'; option: string }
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
 * Memetakan penekanan tombol keyboard fisik menjadi aksi koreksi soal PG cepat
 * tanpa mengganggu saat pengguna sedang mengetik di kolom input/textarea/select.
 */
export function mapKeyboardEventToCorrectionAction(
  event: KeyboardEventLike,
  availableOptions: string[]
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

  const upper = rawKey.toUpperCase();
  if (availableOptions.includes(upper)) {
    return { type: 'SELECT_OPTION', option: upper };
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
 * Menentukan nomor soal fokus berikutnya setelah guru memilih huruf jawaban (A/B/C/D).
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
