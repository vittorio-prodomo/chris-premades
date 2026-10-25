import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropHeight, heightDC, fallDiceCount, landingSplit, landingMissDamage, plungeSplit, sizeIndex, aimMode, knockedProne, landingOutcome, isAdjacent, squareTaken, plungeOutcome, dodgeLine, landingDealsDamage } from './dropRules.mjs';

test('height is faller minus target; level or higher target is unknown', () => {
    assert.equal(dropHeight(25, 0), 25);
    assert.equal(dropHeight(10, 10), null);
    assert.equal(dropHeight(0, 15), null);
    assert.equal(dropHeight(undefined, 0), null);
});

test('the height DC table, including the +2 per further 10 ft', () => {
    for (let [h, dc] of [[5, 10], [10, 10], [20, 10], [21, 13], [30, 13], [31, 15], [40, 15], [41, 17], [50, 17], [51, 19], [60, 19]]) assert.equal(heightDC(h), dc, `${h} ft`);
});

test('fall dice: 1d6 per FULL 10 ft', () => {
    assert.deepEqual([9, 10, 19, 20, 35].map(fallDiceCount), [0, 1, 1, 2, 3]);
});

test('landing hit: no damage at 10 ft or less, 2/3 vs 1/3 above (faller rounded down)', () => {
    assert.deepEqual(landingSplit(10, 6), {target: 0, faller: 0});
    assert.deepEqual(landingSplit(30, 12), {target: 8, faller: 4});
    assert.deepEqual(landingSplit(20, 7), {target: 5, faller: 2});
    assert.deepEqual(landingSplit(20, 2), {target: 2, faller: 0});
});

test('landing miss: full damage above 10 ft, none at 10 ft or less', () => {
    assert.equal(landingMissDamage(10, 5), 0);
    assert.equal(landingMissDamage(15, 5), 5);
});

test('plunge hit: all to the target up to 20 ft, 2/3 vs 1/3 above', () => {
    assert.deepEqual(plungeSplit(20, 9), {target: 9, faller: 0});
    assert.deepEqual(plungeSplit(30, 12), {target: 8, faller: 4});
});

test('size: advantage vs larger, disadvantage vs smaller, prone unless two or more sizes larger', () => {
    assert.equal(sizeIndex('med'), 2);
    assert.equal(aimMode('med', 'lg'), 'advantage');
    assert.equal(aimMode('med', 'sm'), 'disadvantage');
    assert.equal(aimMode('med', 'med'), 'normal');
    assert.equal(knockedProne('med', 'lg'), true);
    assert.equal(knockedProne('med', 'huge'), false);
    assert.equal(knockedProne('sm', 'huge'), false);
    assert.equal(knockedProne('lg', 'tiny'), true);
});

test('landing outcome: below DC misses; undetected hits; a save meeting the DC dodges', () => {
    assert.equal(landingOutcome({aimTotal: 9, dc: 10, undetected: true, dodgeSave: null}), 'miss');
    assert.equal(landingOutcome({aimTotal: 15, dc: 10, undetected: true, dodgeSave: null}), 'hit');
    assert.equal(landingOutcome({aimTotal: 15, dc: 10, undetected: false, dodgeSave: null}), 'hit');
    assert.equal(landingOutcome({aimTotal: 15, dc: 10, undetected: false, dodgeSave: 15}), 'dodged');
    assert.equal(landingOutcome({aimTotal: 15, dc: 10, undetected: false, dodgeSave: 14}), 'hit');
});

test('adjacency: touching (incl. diagonals) but never overlapping', () => {
    let target = {x: 5, y: 5, w: 1, h: 1};
    assert.equal(isAdjacent({x: 4, y: 4, w: 1, h: 1}, target), true);
    assert.equal(isAdjacent({x: 6, y: 5, w: 1, h: 1}, target), true);
    assert.equal(isAdjacent({x: 5, y: 5, w: 1, h: 1}, target), false);
    assert.equal(isAdjacent({x: 7, y: 5, w: 1, h: 1}, target), false);
    assert.equal(isAdjacent({x: 3, y: 5, w: 2, h: 2}, {x: 5, y: 5, w: 2, h: 2}), true);
});

// Review #2: the landing square must be FREE. The movement check cannot say so for a drop (dnd5e only sees
// tokens in the mover's elevation band, and never treats allies/Tiny/two-sizes-apart as blocking).
test('a landing square is taken when any other token rect overlaps it', () => {
    let square = {x: 4, y: 5, w: 1, h: 1};
    assert.equal(squareTaken(square, []), false);
    assert.equal(squareTaken(square, [{x: 4, y: 5, w: 1, h: 1}]), true);
    assert.equal(squareTaken(square, [{x: 3, y: 4, w: 2, h: 2}]), true);
    assert.equal(squareTaken(square, [{x: 5, y: 5, w: 1, h: 1}, {x: 4, y: 6, w: 1, h: 1}]), false);
});

// Review #7 (re-graded Important): a cancelled or aborted weapon use is NOT a miss — no fall damage, no Prone.
test('plunge outcome: hit / miss / cancelled', () => {
    assert.equal(plungeOutcome(undefined), 'cancelled');
    assert.equal(plungeOutcome(null), 'cancelled');
    assert.equal(plungeOutcome({aborted: true, hitTargets: new Set(['t'])}), 'cancelled');
    assert.equal(plungeOutcome({hitTargets: new Set(['t'])}), 'hit');
    assert.equal(plungeOutcome({hitTargets: new Set()}), 'miss');
});

// T249 minors (2026-10-25).
test('a landing from 10 ft or less hurts nobody, so no fall dice are rolled', () => {
    assert.equal(landingDealsDamage(10), false);
    assert.equal(landingDealsDamage(5), false);
    assert.equal(landingDealsDamage(15), true);
});

test('the dodge line says WHY there was no dodge', () => {
    let hitAim = {aimTotal: 15, dc: 10, undetected: false};
    assert.equal(dodgeLine({...hitAim, dodge: {offered: true, accepted: true, total: 12}}), 'DodgeRoll');
    assert.equal(dodgeLine({...hitAim, dodge: {offered: true, accepted: true, total: null}}), 'DodgeUnrolled');
    assert.equal(dodgeLine({...hitAim, dodge: {offered: true, accepted: false, total: null, unrolled: true}}), 'DodgeUnrolled');
    assert.equal(dodgeLine({...hitAim, dodge: {offered: true, accepted: false, total: null}}), null);
    assert.equal(dodgeLine({...hitAim, dodge: {offered: false, reason: 'used'}}), 'NoReaction');
    assert.equal(dodgeLine({...hitAim, dodge: {offered: false, reason: 'cannot'}}), 'CannotReact');
    assert.equal(dodgeLine({...hitAim, dodge: {offered: false, reason: 'nobody'}}), 'NobodyToAsk');
    assert.equal(dodgeLine({...hitAim, dodge: {offered: false}}), 'NoReaction');
    assert.equal(dodgeLine({...hitAim, undetected: true, dodge: {offered: false}}), null);
    assert.equal(dodgeLine({aimTotal: 8, dc: 10, undetected: false, dodge: {offered: false}}), null);
});

test('gridless: a gap up to the tolerance still counts as next to the target; an overlap never does', () => {
    let target = {x: 5, y: 5, w: 1, h: 1};
    assert.equal(isAdjacent({x: 3.7, y: 5, w: 1, h: 1}, target), false);
    assert.equal(isAdjacent({x: 3.7, y: 5, w: 1, h: 1}, target, 0.5), true);
    assert.equal(isAdjacent({x: 3.4, y: 5, w: 1, h: 1}, target, 0.5), false);
    assert.equal(isAdjacent({x: 4.2, y: 5, w: 1, h: 1}, target, 0.5), false);
    assert.equal(isAdjacent({x: 3.8, y: 3.7, w: 1, h: 1}, target, 0.5), true);
});
