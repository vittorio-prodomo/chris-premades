/*
 * Pure helpers for the Magic Missile volley (queue T251, T252) — no Foundry imports, so they run
 * under node tests.
 */

// T251 — one sound for the whole volley, quieter than Automated Animations' preset (0.75, played
// three times per trigger).
export const VOLLEY_SOUND = {file: 'psfx.1st-level-spells.magic-missile.v1', volume: 0.35};

const SUMMED = ['hpDamage', 'totalDamage', 'rawTotalDamage'];
const LAST = ['newHP', 'newTempHP', 'newTempMax', 'newVitality', 'newVitalitySpent'];

// T252 — midi's damage card entries (flags.midi-qol.undoDamage), one per dart, merged into one per
// creature: HP before the first dart, HP after the last, damage summed. Undo restores the "before"
// values, so undoing the merged row undoes every dart at that creature.
export function mergeDamageEntries(entries) {
    const byActor = new Map();
    for (const entry of entries ?? []) {
        const key = entry.actorUuid ?? entry.targetUuid;
        const merged = byActor.get(key);
        if (!merged) {
            byActor.set(key, {...entry, damageDetail: [...(entry.damageDetail ?? [])], damageMods: [...(entry.damageMods ?? [])]});
            continue;
        }
        for (const field of SUMMED) if (entry[field] !== undefined) merged[field] = (merged[field] ?? 0) + entry[field];
        for (const field of LAST) if (entry[field] !== undefined) merged[field] = entry[field];
        merged.damageDetail.push(...(entry.damageDetail ?? []));
        merged.damageMods.push(...(entry.damageMods ?? []));
        merged.wasHit ||= entry.wasHit;
    }
    return [...byActor.values()];
}

// T252 — the line each creature gets on the cast card.
export function volleyLineKey({darts, shielded}) {
    if (shielded) return 'CHRISPREMADES.Macros.MagicMissile.VolleyShielded';
    return Number(darts) === 1
        ? 'CHRISPREMADES.Macros.MagicMissile.VolleyLineOne'
        : 'CHRISPREMADES.Macros.MagicMissile.VolleyLine';
}
