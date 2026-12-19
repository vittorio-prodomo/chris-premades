// FORK (queue T264, Vittorio 2026-12-19): no after-roll offers on a requested roll whose result only the GM sees.
//
// An offer made once the dice are down (Heroic Inspiration, Tactical Mind, Bardic Inspiration, …) names the number, or gives
// it away just by appearing ("you failed, use it?"). Monk's Token Bar stamps the request's roll mode on the roll
// (`requestRollMode`, see rerollCardMode in reactionPromptText.mjs); 'blindroll' = the result is for the GM only.
//
// Skipped only for somebody who may not see the number: an offer that comes to the GM still appears. And a bonus that applies
// WITHOUT asking must still apply, so those registrations carry `automatic: true`. Everything unmarked counts as an offer
// (hiddenRollOffers.test.mjs reads every registration and fails if one of them is marked wrong).

/** @param {object} options the roll's options — the ORIGINAL ones: a bonus macro may return a fresh roll without them */
export function isGmOnlyRequest(options) {
    return options?.requestRollMode === 'blindroll';
}

/** Does this 'bonus' / 'sceneBonus' trigger run? `askedIsGM`: would its question go to a GM? */
export function bonusRuns(trigger, gmOnly, askedIsGM) {
    return !gmOnly || !!askedIsGM || trigger?.automatic === true;
}
