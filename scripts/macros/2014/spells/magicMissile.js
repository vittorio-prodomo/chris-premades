import {activityUtils, actorUtils, animationUtils, consumeArgonDistribution, dialogUtils, effectUtils, errors, genericUtils, itemUtils, socketUtils, workflowUtils} from '../../../utils.js';
import {SHIELD_PROMPT_SECONDS, shieldPromptKey} from '../../../lib/utilities/reactionPromptText.mjs';
import {VOLLEY_SOUND, volleyLineKey} from '../../../lib/utilities/magicMissileVolley.mjs';
import {socket, sockets} from '../../../lib/sockets.js';

// Consumption is DEFERRED for Magic Missile casts (faerieFire.js pattern): the slot used to be
// spent before rollFinished, so cancelling the dart-distribution dialog needed a refund plus a
// second "cancelled" chat card. Deferring the spend to the macro below means a cancel simply
// removes the cast card — nothing was ever consumed, no refund card needed.
const pendingCasts = new Map();

function isMagicMissile(item) {
    return item?.flags?.['chris-premades']?.info?.identifier === 'magicMissile';
}

// Runs inside Activity#consume AFTER the usage dialog, so the chosen upcast level is already
// fixed on the usage card. Scoped to the item's MAIN cast activity — the per-bolt synthetic
// activities consume nothing and must not create pending entries. The macro's own deferred
// consume() call passes back through here via the marker.
Hooks.on('dnd5e.preActivityConsumption', (activity, usageConfig) => {
    if (usageConfig?.chrisPremades?.magicMissileDeferred) return;
    if (!isMagicMissile(activity.item)) return;
    if (activityUtils.getIdentifier(activity) !== 'magicMissile') return;
    pendingCasts.set(activity.item.uuid, {ts: Date.now()});
    usageConfig.consume = false;
});

// ⚠️ FORK PATCH (queue T251): Automated Animations matched "Magic Missile" and played its sound once
// at the cast (the main activity is a utility use) and again on every dart's damage roll, each time
// repeated three times. This macro draws the darts and plays one sound for the volley itself.
Hooks.on('AutomatedAnimations-WorkflowStart', data => {
    if (isMagicMissile(data?.item)) data.stopWorkflow = true;
});

// ⚠️ FORK PATCH (queue T252): every dart is its own workflow (separate damage — a Concentration save
// per dart), so each leaves a spell card and a GM damage card. Tag them with the volley so they can
// be hidden: the cast card sums the darts per creature, and one merged GM damage card replaces theirs.
const activeVolleys = new Map();
Hooks.on('midi-qol.targetingComplete', workflow => {
    let volleyId = activeVolleys.get(workflow.actor?.uuid);
    if (!volleyId || !isMagicMissile(workflow.item) || activityUtils.getIdentifier(workflow.activity) === 'magicMissile') return;
    workflow.flagTags = foundry.utils.mergeObject(workflow.flagTags ?? {}, {'chris-premades': {magicMissileVolley: volleyId}});
});
Hooks.on('renderChatMessageHTML', (message, html) => {
    if (message.flags?.['chris-premades']?.magicMissileVolley) html.style.display = 'none';
});
// After dnd5e's own pass: it rebuilds a usage card's content after renderChatMessageHTML has run.
Hooks.on('dnd5e.renderChatMessage', (message, html) => {
    let rows = message.flags?.['chris-premades']?.magicMissileSummary;
    if (!rows?.length) return;
    let content = html.querySelector('.message-content');
    if (!content || content.querySelector('.cpr-magic-missile-volley')) return;
    let veil = game.modules.get('npc-name-veil')?.active ? game.modules.get('npc-name-veil').api : undefined;
    let esc = foundry.utils.escapeHTML;
    let list = document.createElement('ul');
    list.className = 'cpr-magic-missile-volley';
    for (let row of rows) {
        let token = fromUuidSync(row.tokenUuid);
        // The name veil's chat rule: the GM reads real names, everyone else what their table knows.
        let name = token ? (game.user.isGM ? token.name : (veil?.getDisplayName?.(token, {omniscient: false}) ?? token.name)) : '?';
        let item = document.createElement('li');
        item.innerHTML = genericUtils.format(volleyLineKey(row), {
            name: `<strong>${esc(name)}</strong>`,
            count: Number(row.darts),
            damage: Number(row.damage),
            type: esc(CONFIG.DND5E.damageTypes[row.type]?.label ?? row.type ?? '')
        });
        list.append(item);
    }
    content.append(list);
});

function playVolleySound(configured) {
    let file = configured || VOLLEY_SOUND.file;
    if (!globalThis.Sequence || !file) return;
    if (!configured && !Sequencer.Database.entryExists(file)) return;
    new Sequence().sound().file(file).volume(VOLLEY_SOUND.volume).play();
}

// Nothing was consumed (deferred), so removing the usage card leaves the cancelled cast with
// zero footprint; a toast still tells the caster what happened.
async function cancelCast(workflow, message) {
    if (message) await message.delete().catch(() => {});
    genericUtils.notify(genericUtils.format('CHRISPREMADES.Macros.MagicMissile.Cancelled', {name: workflow.item.name}), 'info', {localize: false});
}

async function use({workflow}) {
    let pending = pendingCasts.get(workflow.item.uuid);
    pendingCasts.delete(workflow.item.uuid);
    if (pending && Date.now() - pending.ts > 60000) pending = undefined;
    let message = workflow.itemCardUuid ? await fromUuid(workflow.itemCardUuid) : undefined;
    let scaling = message?.system?.scaling ?? 0;
    if (!workflow.targets.size) {
        if (pending) await cancelCast(workflow, message);
        return;
    }
    if (pending) {
        // With the spend deferred, use() no longer aborts on an empty slot — run dnd5e's own
        // affordability check before offering the distribution dialog.
        let dryRun = await workflow.activity._prepareUsageUpdates({consume: true, scaling}, {returnErrors: true});
        if (foundry.utils.getType(dryRun) !== 'Object') {
            dryRun?.forEach?.(err => ui.notifications.warn(err.message));
            await cancelCast(workflow, message);
            return;
        }
    }
    let maxMissiles = 2 + workflowUtils.getCastLevel(workflow);
    let selection;
    let argonSel = consumeArgonDistribution(workflow);
    if (argonSel) {
        // Darts were distributed on-canvas via Argon's stacking picker. The bridge resolves the cast
        // level before the picker, so the count is always exact — no top-up needed.
        selection = argonSel;
    } else if (workflow.targets.size === maxMissiles) {
        // As many targets as missiles: fire one bolt at each and skip the distribution dialog.
        selection = [...workflow.targets].map(token => ({document: token, value: 1}));
    } else {
        let result = await dialogUtils.selectTargetDialog(workflow.item.name, genericUtils.format('CHRISPREMADES.Macros.MagicMissile.Select', {maxMissiles}), workflow.targets, {
            type: 'selectAmount',
            maxAmount: maxMissiles
        });
        selection = result ? result[0] : undefined;
        if (!selection || !selection.length) {
            if (pending) {
                await cancelCast(workflow, message);
            } else {
                // Consumption wasn't deferred for this cast (hook missed it) — fall back to the
                // old spend-then-refund cleanup.
                let refunded = await refundSpellSlot(workflow);
                await ChatMessage.create({
                    speaker: ChatMessage.implementation.getSpeaker({token: workflow.token}),
                    content: `<em>${workflow.item.name} cancelled${refunded ? ' — spell slot refunded' : ''}.</em>`
                });
            }
            return;
        }
    }
    let rollEach = itemUtils.getConfig(workflow.item, 'rollEach');
    let feature = activityUtils.getActivityByIdentifier(workflow.item, 'magicMissileBolt');
    let featureFlat = activityUtils.getActivityByIdentifier(workflow.item, 'magicMissileFlat');
    if (!feature && rollEach) {
        errors.missingActivity('magicMissileBolt');
        return;
    } else if (!featureFlat && !rollEach) {
        errors.missingActivity('magicMissileFlat');
        return;
    }
    if (pending) {
        // Distribution confirmed: perform the deferred consumption now. Mirrors the chat card's
        // own "Consume Resource" handler so the card's Refund button keeps working.
        let messageConfig = {};
        let usageConfig = {consume: true, scaling, workflow, chrisPremades: {magicMissileDeferred: true}};
        let cause = message?.system?.cause;
        let linkedActivity = cause ? workflow.activity.getLinkedActivity?.(cause) : undefined;
        if (linkedActivity) usageConfig.cause = {activity: linkedActivity.relativeUUID, resources: linkedActivity.consumption.targets.length > 0};
        await workflow.activity.consume(usageConfig, messageConfig);
        if (message && !foundry.utils.isEmpty(messageConfig.data)) await message.update(messageConfig.data);
    }
    let damageFormula = feature.damage.parts[0].formula;
    let damageType = feature.damage.parts[0].types.first();
    let activityData;
    if (!rollEach) {
        let damageRoll = await new CONFIG.Dice.DamageRoll(damageFormula, workflow.activity.getRollData(), {type: damageType}).evaluate();
        await MidiQOL.displayDSNForRoll(damageRoll);
        activityData = activityUtils.withChangedDamage(featureFlat, damageRoll.total.toString(), [damageType]);
    }
    let shieldedFeatureData = feature.clone({'damage.parts': []}, {keepId: true}).toObject();
    let playAnimation = itemUtils.getConfig(workflow.item, 'playAnimation') && animationUtils.jb2aCheck();
    let colors = [ 'grey', 'dark_red', 'orange', 'yellow', 'green', 'blue', 'purple'];
    let lastColor = Math.floor((Math.random() * colors.length));
    let colorSelection = itemUtils.getConfig(workflow.item, 'color');
    let sound = itemUtils.getConfig(workflow.item, 'sound');
    if (playAnimation && colorSelection === 'random' || colorSelection === 'cycle') await animationUtils.preloadAnimations('jb2a.magic_missile');
    // T251/T252: every Shield question is asked first, then the whole volley strikes at once (RAW: the
    // darts strike simultaneously) with one sound, then each dart is applied as its own damage.
    let volley = [];
    for (let {document: targetToken, value: numBolts} of selection) {
        if (isNaN(numBolts) || numBolts == 0) continue;
        let isShielded = false;
        let shieldItems = itemUtils.getAllItemsByIdentifier(targetToken.actor, 'shield').filter(i => !i.system.hasLimitedUses || i.system.uses.value);
        if (effectUtils.getEffectByIdentifier(targetToken.actor, 'shield')) {
            isShielded = true;
        } else if (!actorUtils.hasUsedReaction(targetToken.actor) && shieldItems.length) {
            shieldItems = shieldItems.filter(i => i.system.method !== 'spell' || i.system.prepared);
            shieldItems = shieldItems.filter(i => i.system.method !== 'pact' || targetToken.actor.system.spells.pact.value);
            shieldItems = shieldItems.filter(i => i.system.hasLimitedUses || !i.system.level || (
                actorUtils.hasSpellSlots(targetToken.actor, i.system.level)
            ) || ['atwill', 'innate'].includes(i.system.method));
            // ⚠️ FORK PATCH (queue T238): the prompt used to say only "Shield as reaction?". Against
            // Magic Missile, Shield does something other than its usual +5 AC — say so, say how many
            // darts are coming, and let the prompt expire (no answer = no Shield). The caster is not
            // named on purpose: this text is composed on the caster's client and shown on the
            // target's, and an NPC caster's name may be veiled there.
            let esc = foundry.utils.escapeHTML;
            let shieldPrompt = genericUtils.format(shieldPromptKey(numBolts), {spell: esc(workflow.item.name), count: Number(numBolts)});
            let selectedSpell = await dialogUtils.selectDocumentDialog(workflow.item.name, shieldPrompt, shieldItems, {userId: socketUtils.firstOwner(targetToken.actor, true), addNoneDocument: true, timeout: SHIELD_PROMPT_SECONDS});
            if (selectedSpell) {
                await socketUtils.remoteRollItem(selectedSpell, {}, {targetUuids: [targetToken.document.uuid]}, socketUtils.firstOwner(targetToken, true));
                if (effectUtils.getEffectByIdentifier(targetToken.actor, 'shield')) isShielded = true;
            }
        }
        volley.push({targetToken, numBolts, isShielded});
    }
    if (playAnimation) {
        for (let {targetToken, numBolts, isShielded} of volley) {
            for (let i = 0; i < numBolts; i++) {
                let path = 'jb2a.magic_missile.';
                if (colorSelection === 'random') {
                    path += colors[Math.floor(Math.random() * colors.length)];
                } else if (colorSelection === 'cycle') {
                    path += colors[lastColor];
                    lastColor++;
                    if (lastColor >= colors.length) lastColor = 0;
                } else {
                    path += colorSelection;
                }
                new Sequence()
                    .effect()
                    .file(path)
                    .atLocation(workflow.token)
                    .stretchTo(targetToken)
                    .randomizeMirrorY()
                    .missed(isShielded)
                    .play();
            }
        }
    }
    if (volley.length) playVolleySound(sound);
    let volleyId = message?.id ?? foundry.utils.randomID();
    let dartOptions = {
        options: {workflowOptions: {targetConfirmation: 'none', skipHeroicInspiration: true}},
        message: {data: {flags: {'chris-premades': {magicMissileVolley: volleyId}}}}
    };
    let summary = [];
    activeVolleys.set(workflow.actor.uuid, volleyId);
    try {
        for (let {targetToken, numBolts, isShielded} of volley) {
            let damage = 0;
            for (let i = 0; i < numBolts; i++) {
                let dart;
                if (isShielded) {
                    dart = await workflowUtils.syntheticActivityDataRoll(shieldedFeatureData, workflow.item, workflow.actor, [targetToken], dartOptions);
                } else if (rollEach) {
                    dart = await workflowUtils.syntheticActivityRoll(feature, [targetToken], dartOptions);
                } else {
                    dart = await workflowUtils.syntheticActivityDataRoll(activityData, workflow.item, workflow.actor, [targetToken], dartOptions);
                }
                if (!isShielded) damage += dart?.damageTotal ?? 0;
            }
            summary.push({tokenUuid: targetToken.document.uuid, darts: numBolts, damage, type: damageType, shielded: isShielded});
        }
    } finally {
        activeVolleys.delete(workflow.actor.uuid);
    }
    if (message && summary.length) await genericUtils.setFlag(message, 'chris-premades', 'magicMissileSummary', summary);
    if (game.user.isGM) {
        await sockets.mergeMagicMissileDamageCards(volleyId);
    } else {
        await socket.executeAsGM(sockets.mergeMagicMissileDamageCards.name, volleyId);
    }
}
async function refundSpellSlot(workflow) {
    // Only leveled ('spell') and pact casting actually consume a slot; at-will/innate/ritual do not.
    let method = workflow.item?.system?.method;
    if (method !== 'spell' && method !== 'pact') return false;
    let slotKey = method === 'pact' ? 'pact' : actorUtils.getEquivalentSpellSlotName(workflow.actor, workflowUtils.getCastLevel(workflow));
    let slot = slotKey ? workflow.actor.system.spells[slotKey] : undefined;
    if (!slot) return false;
    await genericUtils.update(workflow.actor, {['system.spells.' + slotKey + '.value']: Math.min(slot.value + 1, slot.max)});
    return true;
}
export let magicMissile = {
    name: 'Magic Missile',
    version: '1.2.28',
    midi: {
        item: [
            {
                pass: 'rollFinished',
                macro: use,
                priority: 50,
                activities: ['magicMissile']
            }
        ]
    },
    config: [
        {
            value: 'rollEach',
            label: 'CHRISPREMADES.Macros.MagicMissile.RollEach',
            type: 'checkbox',
            default: false,
            category: 'homebrew',
            homebrew: true
        },
        {
            value: 'playAnimation',
            label: 'CHRISPREMADES.Config.PlayAnimation',
            type: 'checkbox',
            default: true,
            category: 'animation'
        },
        {
            value: 'color',
            label: 'CHRISPREMADES.Config.Color',
            type: 'select',
            default: 'purple',
            category: 'animation',
            options: [
                {
                    value: 'blue',
                    label: 'CHRISPREMADES.Config.Colors.Blue',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'green',
                    label: 'CHRISPREMADES.Config.Colors.Green',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'purple',
                    label: 'CHRISPREMADES.Config.Colors.Purple'
                },
                {
                    value: 'yellow',
                    label: 'CHRISPREMADES.Config.Colors.Yellow',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'dark_red',
                    label: 'CHRISPREMADES.Config.Colors.DarkRed',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'orange',
                    label: 'CHRISPREMADES.Config.Colors.Orange',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'grey',
                    label: 'CHRISPREMADES.Config.Colors.Grey',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'random',
                    label: 'CHRISPREMADES.Config.Colors.Random',
                    requiredModules: ['jb2a_patreon']
                },
                {
                    value: 'cycle',
                    label: 'CHRISPREMADES.Config.Colors.Cycle',
                    requiredModules: ['jb2a_patreon']
                }
            ]
        },
        {
            value: 'sound',
            label: 'CHRISPREMADES.Config.Sound',
            type: 'file',
            default: '',
            category: 'sound'
        }
    ]
};