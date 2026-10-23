import {DialogApp, DialogManager} from '../applications/dialog.js';
import {CPRMultipleRollResolver} from '../applications/rollResolverMultiple.js';
import {actorUtils, dialogUtils, genericUtils, itemUtils, workflowUtils} from '../utils.js';
import {Summons} from './summons.js';
import {Teleport} from './teleport.js';
import {mergeDamageEntries} from './utilities/magicMissileVolley.mjs';
async function createEffect(entityUuid, effectData, {concentrationItemUuid, parentEntityUuid}) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    if (concentrationItemUuid) {
        let concentrationItem = await fromUuid(concentrationItemUuid);
        if (concentrationItem) {
            let concentrationEffect = MidiQOL.getConcentrationEffect(concentrationItem.actor, concentrationItem);
            if (concentrationEffect) genericUtils.setProperty(effectData, 'flags.dnd5e.dependentOn', concentrationEffect.uuid);
        }
    }
    if (parentEntityUuid) genericUtils.setProperty(effectData, 'flags.dnd5e.dependentOn', parentEntityUuid);
    let effects = await entity.createEmbeddedDocuments('ActiveEffect', [effectData]);
    if (effects?.length) return effects[0].uuid;
}
async function createEffects(entityUuid, effectDataArray, {concentrationItemUuidArray, parentEntityUuidArray, keepId}) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    for (let i = 0; i < effectDataArray.length; i++) {
        if (concentrationItemUuidArray[i]) {
            let concentrationItem = await fromUuid(concentrationItemUuidArray[i]);
            if (concentrationItem) {
                let concentrationEffect = MidiQOL.getConcentrationEffect(concentrationItem.actor, concentrationItem);
                if (concentrationEffect) genericUtils.setProperty(effectDataArray[i], 'flags.dnd5e.dependentOn', concentrationEffect.uuid);
            }
        }
        if (parentEntityUuidArray[i]) genericUtils.setProperty(effectDataArray[i], 'flags.dnd5e.dependentOn', parentEntityUuidArray[i]);
    }
    let effects = await entity.createEmbeddedDocuments('ActiveEffect', effectDataArray, {keepId});
    if (effects?.length) return effects.map(i => i.uuid);
}
async function deleteEntity(entityUuid) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    await entity.delete();
}
async function updateEntity(entityUuid, updates, options) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    await entity.update(updates, options);
}
async function setFlag(entityUuid, scope, key, value) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    await entity.setFlag(scope, key, value);
}
async function unsetFlag(entityUuid, scope, key) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    await entity.unsetFlag(scope, key);
}
async function createFolder(folderData) {
    let folder = await Folder.create(folderData);
    return folder.uuid;
}
async function createActor(actorData) {
    let actor = await Actor.create(actorData);
    return actor.uuid;
}
async function addDependent(entityUuid, dependentUuids) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    let dependents = await Promise.all(dependentUuids.map(async i => {
        return await fromUuid(i);
    }).filter(j => j));
    await Promise.all(dependents.map(i => i.setFlag('dnd5e', 'dependentOn', entityUuid)));
}
async function createEmbeddedDocuments(entityUuid, type, updates, options) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    let documents = await entity.createEmbeddedDocuments(type, updates, options ?? undefined);
    return documents.map(i => i.uuid);
}
async function updateEmbeddedDocuments(entityUuid, type, updates, options) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    let documents = await entity.updateEmbeddedDocuments(type, updates, options ?? undefined);
    return documents.map(i => i.uuid);
}
async function deleteEmbeddedDocuments(entityUuid, type, ids, options) {
    let entity = await fromUuid(entityUuid);
    if (!entity) return;
    let documents = await entity.deleteEmbeddedDocuments(type, ids, options ?? undefined);
    return documents.map(i => i.uuid);
}
async function updateTargets(targetIds) {
    canvas.tokens?.setTargets(targetIds);
}
async function addFavorites(actorUuid, entityUuids) {
    let actor = await fromUuid(actorUuid);
    if (!actor || !actor.system.addFavorite) return;
    let entities = (await Promise.all(entityUuids.map(i => fromUuid(i)))).filter(Boolean);
    for (let entity of entities) {
        let entityType = entity.documentName;
        if (entityType === 'Item') {
            await actor.system.addFavorite({
                id: entity.getRelativeUUID(entity.actor),
                type: 'item'
            });
        } else if (entityType === 'Activity') {
            await actor.system.addFavorite({
                id: entity.relativeUUID,
                type: 'activity'
            });
        }
    }
}
async function removeFavorites(actorUuid, entityUuids, type='item') {
    let actor = await fromUuid(actorUuid);
    if (!actor) return;
    if (!actor.system.removeFavorite) return;
    let entities = await Promise.all(entityUuids.map(async i => {
        return await fromUuid(i);
    }).filter(j => j));
    if (type === 'item') {
        for (let i of entities) await actor.system.removeFavorite(i.getRelativeUUID(i.actor));
    } else if (type === 'activity') {
        for (let i of entities) await actor.system.removeFavorite(i.relativeUUID);
    }
}
async function dialog(...options) {
    let message = await ChatMessage.create({
        speaker: {alias: game.user.name},
        content: '<hr>' + genericUtils.translate('CHRISPREMADES.Dialog.RemoteMessage') + ' ' + game.user.name + '.'
    });
    let selection = await DialogApp.dialog(...options);
    await genericUtils.remove(message);
    return selection;
}
async function rollItem(itemRef, config, options) {
    let item = await fromUuid(itemRef);
    if (!item) return;
    // ⚠️ FORK PATCH (queue T238): do NOT return the workflow. This runs on another user's client and
    // socketlib sends the return value back over the socket — a midi Workflow is a cyclic object, and
    // serialising it threw "RangeError: Maximum call stack size exceeded" on that client every time
    // (seen live when a player accepted Shield against Magic Missile). No caller reads the value.
    await MidiQOL.completeItemUse(item, config, options);
    return true;
}
async function createSidebarActor(actorUuid, {folderId} = {}) {
    let compendiumActor = await fromUuid(actorUuid);
    if (!compendiumActor) return;
    let actorData = compendiumActor.toObject();
    genericUtils.setProperty(actorData, 'flags.core.sourceId', compendiumActor.uuid);
    if (folderId) genericUtils.setProperty(actorData, 'folder', folderId);
    let actor = await Actor.create(actorData);
    return actor.uuid;
}
async function teleport(tokenUuids, controllingTokenUuid, options={}) {
    let tokens = await Promise.all(tokenUuids.map(async i => {
        return (await fromUuid(i))?.object;
    }).filter(j => j));
    let controllingToken = (await fromUuid(controllingTokenUuid))?.object;
    if (!controllingToken) return;
    if (tokens.length > 1) {
        await Teleport.group(tokens, controllingToken, options);
    } else {
        await Teleport.target(tokens, controllingToken, options);
    }
}
async function spawnSummon(actorUuid, updates, sceneUuid) {
    return Summons.socketSpawn(actorUuid, updates, sceneUuid);
}
async function setReactionUsed(actorUuid) {
    let actor = await fromUuid(actorUuid);
    if (!actor) return;
    return MidiQOL.setReactionUsed(actor);
}
async function removeReactionUsed(actorUuid, force) {
    let actor = await fromUuid(actorUuid);
    if (!actor) return;
    return MidiQOL.removeReactionUsed(actor, force);
}
async function setBonusActionUsed(actorUuid) {
    let actor = await fromUuid(actorUuid);
    if (!actor) return;
    return MidiQOL.setBonusActionUsed(actor);
}
async function removeBonusActionUsed(actorUuid, force) {
    let actor = await fromUuid(actorUuid);
    if (!actor) return;
    return MidiQOL.removeBonusActionUsed(actor, force);
}
async function polymorph(origActorUuid, newActorUuid, options, renderSheet=true) {
    let origActor = await fromUuid(origActorUuid);
    let newActor = await fromUuid(newActorUuid);
    if (!origActor || !newActor) return;
    // eslint-disable-next-line no-undef
    let tokens = await origActor.transformInto(newActor, new dnd5e.dataModels.settings.TransformationSetting(options), {renderSheet});
    return tokens.map(i => i.uuid);
}
async function remoteRoll(rollJSON) {
    let roll = await Roll.fromData(rollJSON).evaluate();
    return roll.toJSON();
}
async function remoteDamageRolls(rollJSONs) {
    let rolls = rollJSONs.map(i => CONFIG.Dice.DamageRoll.fromData(i));
    let resolver = new CPRMultipleRollResolver(rolls);
    await resolver.awaitFulfillment();
    rolls.forEach(async roll => {
        const ast = CONFIG.Dice.parser.toAST(roll.terms);
        roll._total = await roll._evaluateASTAsync(ast);
    });
    resolver.close();
    return rolls.map(i => i.toJSON());
}
async function syntheticItemDataRoll(itemData, actorUuid, targetUuids, {options = {}, config = {}} = {}) {
    let actor = fromUuidSync(actorUuid);
    let targets = targetUuids.map(i => fromUuidSync(i)?.object);
    let item = await itemUtils.syntheticItem(itemData, actor);
    let workflow = await workflowUtils.syntheticItemRoll(item, targets, {options, config});
    return workflow.getSafeMacroData();
}
async function syntheticActivityDataRoll(activityData, itemUuid, targetUuids, {options = {}, config = {}, atLevel = undefined, consumeUsage = false, consumeResources = false} = {}) {
    let item = fromUuidSync(itemUuid);
    let targets = targetUuids.map(i => fromUuidSync(i)?.object);
    let workflow = await workflowUtils.syntheticActivityDataRoll(activityData, item, item.parent, targets, {options, config, atLevel, consumeUsage, consumeResources});
    return workflow.getSafeMacroData();
}
// ⚠️ FORK PATCH (queue T252): a Magic Missile volley leaves one midi damage card per dart, all
// whispered to the GM and hidden by the macro. Replace them with one card whose rows are summed per
// creature (undo restores each creature's HP from before the first dart). GM-side: a player's cast
// cannot read or write the GM's whispered cards.
async function mergeMagicMissileDamageCards(volleyId) {
    let cards = game.messages.filter(m => m.type === 'midi-qol.damage' && m.flags?.['chris-premades']?.magicMissileVolley === volleyId).sort((a, b) => a.timestamp - b.timestamp);
    let groups = Map.groupBy(cards, m => `${m.system.player}|${m.system.doHits}`);
    for (let group of groups.values()) {
        let first = group[0];
        await ChatMessage.create({
            speaker: first.speaker,
            content: '',
            whisper: first.whisper,
            type: first.type,
            style: first.style,
            system: first.system.toObject(),
            flags: {
                'midi-qol': {
                    undoDamage: mergeDamageEntries(group.flatMap(m => m.flags['midi-qol']?.undoDamage ?? [])),
                    actorUuid: first.flags['midi-qol']?.actorUuid
                },
                'chris-premades': {magicMissileVolleyMerged: volleyId}
            }
        });
    }
}
const dialogManager = new DialogManager;
async function queuedDialog(dialogOptions, checkOptions) {
    async function checkValid(checkOptions) {
        if (!checkOptions.actorUuid || !checkOptions.reason) return false;
        let actor = await fromUuid(checkOptions.actorUuid);
        if (!actor) return false;
        switch(checkOptions.reason) {
            case 'reaction':
                if (actorUtils.hasUsedReaction(actor)) return false;
                break;
            case 'bonusAction':
                if (actorUtils.hasUsedBonusAction(actor)) return false;
                break;
        }
        return await dialogUtils.confirm(...dialogOptions);
    }
    return await dialogManager.showDialog(checkValid, checkOptions);
}
export let sockets = {
    createEffect,
    createEffects,
    deleteEntity,
    updateEntity,
    createFolder,
    createActor,
    addDependent,
    createEmbeddedDocuments,
    addFavorites,
    removeFavorites,
    setFlag,
    unsetFlag,
    dialog,
    rollItem,
    createSidebarActor,
    updateEmbeddedDocuments,
    deleteEmbeddedDocuments,
    updateTargets,
    teleport,
    spawnSummon,
    setReactionUsed,
    removeReactionUsed,
    setBonusActionUsed,
    removeBonusActionUsed,
    polymorph,
    remoteRoll,
    remoteDamageRolls,
    syntheticItemDataRoll,
    syntheticActivityDataRoll,
    queuedDialog,
    mergeMagicMissileDamageCards
};
export let socket;
export function registerSockets() {
    socket = socketlib.registerModule('chris-premades');
    Object.keys(sockets).forEach(i => {
        socket.register(i, sockets[i]);
    });
}