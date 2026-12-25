import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { AXE_ITEM } from '@plugins/skills/woodcutting/woodcutting.constants';
import { talkToArcher, talkToMonk, talkToWarrior, talkToWizard } from './adventurers';
import { dragonWeaponsRule } from './dragon-weapons';
import { carveStaff, chopDramenTree, spiritDied } from './dramen-tree';
import { LOST_CITY_JOURNAL } from './journal';
import { HERRINGS, chopHisTree, talkToShamus, useOnHisTree } from './shamus';
import { ARCHER, DRAMEN_BRANCH, DRAMEN_STAFF, KNIFE, MONK, QUEST_ID, SHAMUS, TREE_SPIRIT, WARRIOR, WIZARD } from './stages';
import { openShedDoor, useZanarisRing } from './way-to-zanaris';

setEquipRule('lost-city-dragon-weapons', dragonWeaponsRule);

const HIS_TREE = 'rs:object/2409';

const click = (objectIds: string, options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:lost_city_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 83,
            name: 'Lost City',
            points: 3,
            journalHandler: LOST_CITY_JOURNAL,
            onComplete: {
                // As on ycZSArj7FPE (26 June 2013, 8:26), the staff's size measured on it; Lost City 377 has coins
                questCompleteWidget: {
                    title: 'You have completed the Lost City Of Zanaris Quest!',
                    rewardText: ['Access to Zanaris'],
                    itemId: gameId(DRAMEN_STAFF),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_2',
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(WARRIOR, QUEST_ID, talkToWarrior),
        ...classicTalkHooks(ARCHER, QUEST_ID, talkToArcher),
        ...classicTalkHooks(MONK, QUEST_ID, talkToMonk),
        ...classicTalkHooks(WIZARD, QUEST_ID, talkToWizard),
        ...classicTalkHooks(SHAMUS, QUEST_ID, talkToShamus),
        click(HIS_TREE, 'chop', chopHisTree),
        {
            type: 'item_on_object',
            objectIds: HIS_TREE,
            itemIds: [...Object.values(AXE_ITEM), ...HERRINGS.map(gameId)],
            walkTo: true,
            handler: useOnHisTree,
        },
        click('rs:object/1292', 'chop down', chopDramenTree),
        { type: 'npc_death', npcs: TREE_SPIRIT, handler: spiritDied },
        { type: 'item_on_item', items: [{ item1: DRAMEN_BRANCH, item2: KNIFE }], handler: carveStaff },
        click('rs:object/2406', 'open', openShedDoor),
        click('rs:object/12094', 'use', useZanarisRing),
    ],
};
