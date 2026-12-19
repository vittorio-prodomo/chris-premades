import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {asksOnlyGMs, bonusRuns, isGmOnlyRequest} from './hiddenRollOffers.mjs';

test('only a request whose result is for the GM alone counts', () => {
    assert.equal(isGmOnlyRequest({requestRollMode: 'blindroll'}), true);
    for (let options of [undefined, {}, {requestRollMode: 'gmroll'}, {requestRollMode: 'publicroll'}, {rollMode: 'blindroll'}]) assert.equal(isGmOnlyRequest(options), false);
});

test('on a GM-only result a question is skipped, unless the GM is the one asked', () => {
    assert.equal(bonusRuns({}, true, false), false);
    assert.equal(bonusRuns({}, true, undefined), false);
    assert.equal(bonusRuns({}, true, true), true);
});

test('an automatic bonus always applies, and every other roll is untouched', () => {
    assert.equal(bonusRuns({automatic: true}, true, false), true);
    assert.equal(bonusRuns({}, false, false), true);
});

test("an ally's feature goes to GMs only when every creature that has it belongs to one", () => {
    let flash = () => {}, words = () => {}, ownedByGM = actor => actor.startsWith('npc');
    let npc = {name: 'flash-of-genius', macro: flash, actor: 'npc1'}, pc = {name: 'lampo-di-genio', macro: flash, actor: 'pc1'}, other = {name: 'cutting-words', macro: words, actor: 'npc2'};
    assert.equal(asksOnlyGMs(npc, [npc, other], ownedByGM), true);
    assert.equal(asksOnlyGMs(npc, [npc, pc, other], ownedByGM), false, 'the macro asks the player too, whichever trigger runs');
    assert.equal(asksOnlyGMs(pc, [npc, pc], ownedByGM), false);
    assert.equal(asksOnlyGMs(other, [npc, pc, other], ownedByGM), true);
    assert.equal(asksOnlyGMs(npc, [npc], () => undefined), false, 'nobody to ask is not a GM');
});

// ---- every registration in the macro library ----
const root = fileURLToPath(new URL('../../macros', import.meta.url));
const files = (dir) => readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);
const ASKS = /dialogUtils\.|DialogApp|Dialog\.|workflowUtils\.|selectDie\(/;
function asks(name, bodies, seen = new Set()) {
    let body = bodies.get(name);
    if (!body || seen.has(name)) return false;
    seen.add(name);
    return ASKS.test(body) || [...bodies.keys()].some(k => k !== name && new RegExp(`\\b${k}\\(`).test(body) && asks(k, bodies, seen));
}
function registrations() {
    let found = [];
    for (let file of files(root)) {
        let source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
        if (!/pass: '(bonus|sceneBonus)'/.test(source)) continue;
        // a function ends at the first line that starts with `}` — or on its own line, for a one-liner
        let bodies = new Map([...source.matchAll(/^(?:export )?(?:async )?function (\w+)\b(?:[^\n]*\}$|[\s\S]*?\n\})/gm)].map(m => [m[1], m[0]]));
        for (let [entry] of source.matchAll(/\{[^{}]*pass: '(?:bonus|sceneBonus)'[^{}]*\}/g)) {
            let macro = entry.match(/macro: (\w+)/)?.[1];
            found.push({file: file.slice(root.length + 1), macro, known: bodies.has(macro), asks: asks(macro, bodies), automatic: /automatic: true/.test(entry)});
        }
    }
    return found;
}

test('every after-roll bonus either asks somebody or is marked automatic', () => {
    let all = registrations();
    let written = files(root).reduce((n, f) => n + (readFileSync(f, 'utf8').match(/pass: '(bonus|sceneBonus)'/g)?.length ?? 0), 0);
    assert.equal(all.length, written, 'a registration was not parsed');
    assert.ok(all.length > 50);
    assert.deepEqual(all.filter(r => !r.known), [], 'a macro function was not found in its own file');
    assert.deepEqual(all.filter(r => r.asks === r.automatic), [], 'asks and is marked automatic, or neither');
});
