/*
 * Pure helpers for two prompt tweaks (queue T237, T238) — no Foundry imports, so they run under
 * node tests.
 */

// T238 — seconds the "cast Shield against these darts?" prompt stays open. No answer = no Shield.
export const SHIELD_PROMPT_SECONDS = 30;

// T238 — one dart reads differently from several.
export function shieldPromptKey(bolts) {
    return Number(bolts) === 1
        ? 'CHRISPREMADES.Macros.MagicMissile.ShieldPromptOne'
        : 'CHRISPREMADES.Macros.MagicMissile.ShieldPrompt';
}

// T237 — dnd5e-declared-advantage stamps `portentD20` on a roll whose d20 was replaced by a Portent
// die. That d20 was never rolled, so there is nothing for Heroic Inspiration to reroll.
// T255 — the same for the GM's "Force the d20 result" field (T220), which stamps `forcedD20`: a face
// the GM fixed (Portent on another creature, a ruling) must not be offered for a reroll either.
export function isReplacedD20(roll) {
    return roll?.options?.portentD20 != null || roll?.options?.forcedD20 != null;
}

// FORK (queue T264) — a check or save REQUESTED by the GM (Monk's Token Bar) with a hidden result carries the roll mode
// that keeps it hidden (`requestRollMode`). The Heroic Inspiration card names the old and the new face of the d20, so
// on such a roll it follows that mode; every other reroll stays public, as a table event.
export function rerollCardMode(roll) {
    let mode = roll?.options?.requestRollMode;
    return ['gmroll', 'blindroll'].includes(mode) ? mode : 'publicroll';
}
