export const SWOT_TOTAL_STEPS = 4;
export const SWOT_STEP_TRANSITION_COOLDOWN_MS = 350;

export interface SwotWizardSubmitGuardInput {
  currentStep: number;
  totalSteps?: number;
  explicitSubmitIntent: boolean;
  enteredFinalStepAtMs: number;
  nowMs?: number;
  cooldownMs?: number;
}

export type SwotWizardSubmitDecision =
  | { allowed: false; action: 'ADVANCE_STEP' }
  | { allowed: false; action: 'IMPLICIT_BLOCK' }
  | { allowed: false; action: 'COOLDOWN_BLOCK' }
  | { allowed: true; action: 'SUBMIT' };

/**
 * Prevents accidental form submission during multi-step transitions (e.g. clicking "Lanjut"
 * on step 3 -> step 4, React DOM button reconciliation, double-tap, or Enter key press).
 */
export function evaluateSwotWizardSubmitGuard(
  input: SwotWizardSubmitGuardInput
): SwotWizardSubmitDecision {
  const totalSteps = input.totalSteps ?? SWOT_TOTAL_STEPS;
  const cooldownMs = input.cooldownMs ?? SWOT_STEP_TRANSITION_COOLDOWN_MS;
  const nowMs = input.nowMs ?? Date.now();

  if (input.currentStep < totalSteps) {
    return { allowed: false, action: 'ADVANCE_STEP' };
  }

  if (!input.explicitSubmitIntent) {
    return { allowed: false, action: 'IMPLICIT_BLOCK' };
  }

  if (
    input.enteredFinalStepAtMs > 0 &&
    nowMs - input.enteredFinalStepAtMs < cooldownMs
  ) {
    return { allowed: false, action: 'COOLDOWN_BLOCK' };
  }

  return { allowed: true, action: 'SUBMIT' };
}

/**
 * Validates Step 2 ("Bidang yang Ingin Disorot"): at least one focus topic must be selected
 * before advancing to Step 3.
 */
export function validateSwotWizardStep2(
  topicTags: unknown
): { ok: true } | { ok: false; message: string } {
  if (!Array.isArray(topicTags) || topicTags.filter((t) => typeof t === 'string' && t.trim()).length === 0) {
    return {
      ok: false,
      message: 'Pilih minimal satu bidang yang ingin disorot sebelum melanjutkan ke langkah berikutnya.',
    };
  }
  return { ok: true };
}

