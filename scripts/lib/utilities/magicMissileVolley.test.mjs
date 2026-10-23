import test from 'node:test';
import assert from 'node:assert/strict';
import {VOLLEY_SOUND, mergeDamageEntries, volleyLineKey} from './magicMissileVolley.mjs';

const dart = (actorUuid, oldHP, newHP, extra = {}) => ({
    actorUuid, targetUuid: 'Scene.s.Token.' + actorUuid, damageSelector: 'combinedDamage', wasHit: true,
    oldHP, newHP, oldTempHP: 0, newTempHP: 0, hpDamage: oldHP - newHP, totalDamage: oldHP - newHP, rawTotalDamage: oldHP - newHP,
    damageDetail: [{type: 'force', value: oldHP - newHP}], damageMods: [], calcDamageOptions: {midi: {}}, updateOptions: {}, ...extra
});

test('T252 two darts at one creature become one entry that undoes back to its HP before the first dart', () => {
    const merged = mergeDamageEntries([dart('A', 20, 15), dart('A', 15, 10)]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].oldHP, 20);
    assert.equal(merged[0].newHP, 10);
    assert.equal(merged[0].hpDamage, 10);
    assert.equal(merged[0].totalDamage, 10);
    assert.equal(merged[0].rawTotalDamage, 10);
    assert.deepEqual(merged[0].damageDetail, [{type: 'force', value: 5}, {type: 'force', value: 5}]);
});

test('T252 creatures keep the order they were first hit in, one row each', () => {
    const merged = mergeDamageEntries([dart('A', 20, 15), dart('B', 9, 4), dart('A', 15, 10)]);
    assert.deepEqual(merged.map(e => [e.actorUuid, e.oldHP, e.newHP]), [['A', 20, 10], ['B', 9, 4]]);
});

test('T252 temporary hit points: before the first dart, after the last', () => {
    const merged = mergeDamageEntries([
        dart('A', 20, 20, {oldTempHP: 6, newTempHP: 1, hpDamage: 0, totalDamage: 5}),
        dart('A', 20, 16, {oldTempHP: 1, newTempHP: 0, hpDamage: 4, totalDamage: 5})
    ]);
    assert.equal(merged[0].oldTempHP, 6);
    assert.equal(merged[0].newTempHP, 0);
    assert.equal(merged[0].hpDamage, 4);
    assert.equal(merged[0].totalDamage, 10);
});

test('T252 a dart at an already-downed creature still merges cleanly', () => {
    const merged = mergeDamageEntries([dart('A', 4, 0, {hpDamage: 4, totalDamage: 5}), dart('A', 0, 0, {hpDamage: 0, totalDamage: 5})]);
    assert.equal(merged[0].oldHP, 4);
    assert.equal(merged[0].newHP, 0);
    assert.equal(merged[0].hpDamage, 4);
    assert.equal(merged[0].totalDamage, 10);
});

test('T252 merging does not touch the stored entries', () => {
    const first = dart('A', 20, 15);
    mergeDamageEntries([first, dart('A', 15, 10)]);
    assert.equal(first.newHP, 15);
    assert.equal(first.damageDetail.length, 1);
});

test('T252 nothing to merge gives nothing', () => {
    assert.deepEqual(mergeDamageEntries([]), []);
    assert.deepEqual(mergeDamageEntries(undefined), []);
});

test('T252 the summary line: Shield, one dart, several darts', () => {
    assert.equal(volleyLineKey({darts: 2, shielded: true}), 'CHRISPREMADES.Macros.MagicMissile.VolleyShielded');
    assert.equal(volleyLineKey({darts: 1, shielded: false}), 'CHRISPREMADES.Macros.MagicMissile.VolleyLineOne');
    assert.equal(volleyLineKey({darts: 3, shielded: false}), 'CHRISPREMADES.Macros.MagicMissile.VolleyLine');
});

test('T251 the volley plays one quieter PSFX sound, never repeated', () => {
    assert.equal(VOLLEY_SOUND.file, 'psfx.1st-level-spells.magic-missile.v1');
    assert.ok(VOLLEY_SOUND.volume > 0 && VOLLEY_SOUND.volume < 0.75);
});
