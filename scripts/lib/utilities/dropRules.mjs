/**
 * T249 — the two homebrew drop rules as pure arithmetic (notes/table-rules/*.md, agreed 2026-10-15).
 * Nothing here touches Foundry.
 */
const SIZES = ['tiny', 'sm', 'med', 'lg', 'huge', 'grg'];

export function dropHeight(fallerElevation, targetElevation) {
    let height = Number(fallerElevation) - Number(targetElevation);
    return Number.isFinite(height) && height > 0 ? height : null;
}
export function heightDC(height) {
    if (height <= 20) return 10;
    if (height <= 30) return 13;
    if (height <= 40) return 15;
    return 15 + 2 * Math.ceil((height - 40) / 10);
}
export function fallDiceCount(height) {
    return Math.floor(Math.max(0, height) / 10);
}
function twoThirds(total) {
    let faller = Math.floor(total / 3);
    return {target: total - faller, faller};
}
/** Landing on a creature from 10 ft or less hurts nobody, hit or miss. */
export function landingDealsDamage(height) {
    return height > 10;
}
export function landingSplit(height, total) {
    return landingDealsDamage(height) ? twoThirds(total) : {target: 0, faller: 0};
}
export function landingMissDamage(height, total) {
    return landingDealsDamage(height) ? total : 0;
}
export function plungeSplit(height, total) {
    return height <= 20 ? {target: total, faller: 0} : twoThirds(total);
}
export function sizeIndex(size) {
    let index = SIZES.indexOf(size);
    return index < 0 ? 2 : index;
}
export function aimMode(fallerSize, targetSize) {
    let diff = sizeIndex(targetSize) - sizeIndex(fallerSize);
    return diff >= 1 ? 'advantage' : diff <= -1 ? 'disadvantage' : 'normal';
}
export function knockedProne(fallerSize, targetSize) {
    return sizeIndex(targetSize) - sizeIndex(fallerSize) < 2;
}
export function landingOutcome({aimTotal, dc, undetected, dodgeSave}) {
    if (aimTotal < dc) return 'miss';
    if (undetected || dodgeSave === null || dodgeSave === undefined) return 'hit';
    return dodgeSave >= aimTotal ? 'dodged' : 'hit';
}
/**
 * The card's dodge line (a key under LandingOnACreature), from GPS's offerReactionSave answer:
 * `{offered, accepted, total, reason, unrolled}`. Null when there is nothing to say (no dodge was
 * possible because the aim missed or the faller was undetected, or the target declined).
 */
export function dodgeLine({aimTotal, dc, undetected, dodge}) {
    if (undetected || aimTotal < dc || !dodge) return null;
    if (dodge.accepted) return Number.isFinite(dodge.total) ? 'DodgeRoll' : 'DodgeUnrolled';
    if (dodge.unrolled) return 'DodgeUnrolled';
    if (dodge.offered) return null;
    if (dodge.reason === 'cannot') return 'CannotReact';
    if (dodge.reason === 'nobody' || dodge.reason === 'noActor') return 'NobodyToAsk';
    return 'NoReaction';
}
/**
 * Rects in grid cells. `tolerance` (cells) is the gap still counted as touching: 0 on a grid, where
 * positions snap; a gridless map places tokens freely, so an exact touch would almost never happen.
 */
export function isAdjacent(a, b, tolerance = 0) {
    let overlapX = a.x < b.x + b.w && b.x < a.x + a.w;
    let overlapY = a.y < b.y + b.h && b.y < a.y + a.h;
    if (overlapX && overlapY) return false;
    let gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0);
    let gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
    return gapX <= tolerance && gapY <= tolerance;
}
/** The gap still counted as "next to" on a gridless map: half a grid unit. */
export const GRIDLESS_TOUCH = 0.5;
/** Whether any of `others` (grid-cell rects) overlaps the landing square. */
export function squareTaken(square, others) {
    return (others ?? []).some(o => square.x < o.x + o.w && o.x < square.x + square.w && square.y < o.y + o.h && o.y < square.y + square.h);
}
/** A Plunging Attack's weapon use: no workflow, or an aborted one, was CANCELLED — never a miss (review #7). */
export function plungeOutcome(attackWorkflow) {
    if (!attackWorkflow || attackWorkflow.aborted) return 'cancelled';
    return attackWorkflow.hitTargets?.size ? 'hit' : 'miss';
}
