import {compendiumUtils, constants, genericUtils, itemUtils} from '../utils.js';
let ACTION_RULE_MAPPING = {
    'Check Cover': 'cover',
    Fall: 'falling',
    Jump: 'jumping',
    'Knock Out': 'knockingacreatureout',
    Squeeze: 'squeezing',
    Stabilize: 'stabilizing',
    Suffocation: 'suffocating',
    Underwater: 'underwatercombat'
};
async function createToken(token, options, userId) {
    if (userId != game.user.id) return;
    let actorType = token.actor?.type;
    if (!(actorType === 'character' || actorType === 'npc')) return;
    let mode = genericUtils.getCPRSetting('addActions');
    let link = token.actor.prototypeToken.actorLink;
    if (mode < 7) {
        let linkedModes = [1, 3, 4, 6];
        if (link && !linkedModes.includes(mode)) return;
        if (!link && linkedModes.slice(0, 3).includes(mode)) return;
        let characterModes = [1, 2, 3, 7, 8];
        if (actorType === 'character' && !characterModes.includes(mode)) return;
        if (actorType === 'npc' && characterModes.includes(mode)) return;
    } else if (mode === 7) {
        if (!link) return;
    } else if (mode === 8) {
        if (link) return;
    }
    let rules = game.settings.get('dnd5e', 'rulesVersion') === 'modern' ? '2024' : '2014';
    let circleCast = genericUtils.getCPRSetting('circleCast');
    let healingSurge = genericUtils.getCPRSetting('healingSurge');
    if (genericUtils.getCPRSetting('actionMode') === 1) {
        let item = itemUtils.getItemByIdentifier(token.actor, 'genericActions');
        if (item) return;
        let packId = constants.packs.miscellaneous;
        if (!game.packs.get(packId)) return;
        let itemName = 'Generic Actions ' + '(' + rules + ')';
        let itemData = await compendiumUtils.getItemFromCompendium(packId, itemName, {object: true, translate: 'CHRISPREMADES.Macros.GenericActions.Name'});
        itemData.system.source.rules = rules;
        await itemUtils.createItems(token.actor, [itemData], {section: genericUtils.translate('CHRISPREMADES.Generic.Actions')});
    } else {
        let packId = rules === '2024' ? constants.modernPacks.actions : constants.packs.actions;
        let pack = game.packs.get(packId);
        if (!pack) return;
        await pack.getDocuments();
        let updates = await Promise.all(pack.contents.filter(i => !token.actor.items.getName(i.name)).map(async j => {
            // FORK PATCH (T249 minors): a POINTER entry (Improvised Weapon) is replaced by the item it
            // names — on a sheet nothing would run it (Generic Actions launches it in mode 1).
            let launchUuid = j.flags?.['chris-premades']?.launchUuid;
            let launched = launchUuid ? await fromUuid(launchUuid) : null;
            if (launchUuid && !launched) return null;
            let itemData = genericUtils.duplicate((launched ?? j).toObject());
            delete itemData._id;
            if (launched) return itemData;
            // An entry carrying its own rule text keeps it (the journal has no page for it).
            if (!itemData.system.description.value) itemData.system.description.value = itemUtils.getItemDescription(itemData.name);
            if (!itemData.system.description.value) {
                let ruleKey = ACTION_RULE_MAPPING[j.name] ?? j.name.toLowerCase().replace(/\s+/g, '');
                let reference = CONFIG.DND5E.rules?.[ruleKey];
                let journal = await fromUuid(reference);
                if (journal) itemData.system.description.value = itemUtils.getJournalPageContent(journal);
            }
            return itemData;
        }));
        updates = updates.filter(i => i && !token.actor.items.getName(i.name));
        if (!circleCast) updates = updates.filter(i => i.name != 'Circle Cast');
        if (!healingSurge) updates = updates.filter(i => i.name != 'Healing Surge');
        if (!updates.length) return;
        await itemUtils.createItems(token.actor, updates, {section: genericUtils.translate('CHRISPREMADES.Generic.Actions')});
    }
}
export let actions = {
    createToken
};