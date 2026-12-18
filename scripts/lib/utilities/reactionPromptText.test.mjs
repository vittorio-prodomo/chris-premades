import test from 'node:test';
import assert from 'node:assert/strict';
import {SHIELD_PROMPT_SECONDS, shieldPromptKey, isReplacedD20, rerollCardMode} from './reactionPromptText.mjs';

test('T238 the Shield-vs-Magic-Missile prompt names the darts, singular and plural', () => {
    assert.equal(shieldPromptKey(1), 'CHRISPREMADES.Macros.MagicMissile.ShieldPromptOne');
    assert.equal(shieldPromptKey(3), 'CHRISPREMADES.Macros.MagicMissile.ShieldPrompt');
    assert.equal(shieldPromptKey('1'), 'CHRISPREMADES.Macros.MagicMissile.ShieldPromptOne');
    assert.equal(shieldPromptKey(undefined), 'CHRISPREMADES.Macros.MagicMissile.ShieldPrompt');
});

test('T238 the prompt expires like the other reaction prompts', () => {
    assert.equal(SHIELD_PROMPT_SECONDS, 30);
});

test('T237 a d20 replaced by a Portent die is not offered a Heroic Inspiration reroll', () => {
    assert.equal(isReplacedD20({options: {portentD20: 15}}), true);
    assert.equal(isReplacedD20({options: {portentD20: 1}}), true);
    assert.equal(isReplacedD20({options: {}}), false);
    assert.equal(isReplacedD20({options: {portentD20: null}}), false);
    assert.equal(isReplacedD20(undefined), false);
    // T255 — the GM's forced face counts as a replaced d20 too
    assert.equal(isReplacedD20({options: {forcedD20: 17}}), true);
    assert.equal(isReplacedD20({options: {forcedD20: 1}}), true);
    assert.equal(isReplacedD20({options: {forcedD20: null}}), false);
    assert.equal(isReplacedD20({options: {forcedD20: 20, portentD20: 5}}), true);
});

test('the Heroic Inspiration card follows a requested roll whose result is hidden (T264)', () => {
    assert.equal(rerollCardMode({options: {requestRollMode: 'gmroll'}}), 'gmroll');
    assert.equal(rerollCardMode({options: {requestRollMode: 'blindroll'}}), 'blindroll');
});

test('every other reroll card stays public (T264)', () => {
    for (let roll of [undefined, {}, {options: {}}, {options: {requestRollMode: 'publicroll'}}, {options: {rollMode: 'gmroll'}}])
        assert.equal(rerollCardMode(roll), 'publicroll');
});
