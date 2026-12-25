import { gameId } from '@engine/config/item-keys';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToAris } from './aris';
import { pourIntoDrain, searchDrain, takeSewerKey } from './drain';
import { DEMON_SLAYER_JOURNAL } from './journal';
import { talkToPrysin } from './prysin';
import { talkToRovin } from './rovin';
import { ARIS, DRAIN_WATER, PRYSIN, QUEST_ID, ROVIN, SILVERLIGHT, TRAIBORN, demonSlayerVarps } from './stages';
import { STONE_CIRCLE, enterStoneCircle } from './stone-circle';
import { talkToTraiborn } from './traiborn';

export default {
    pluginId: 'rs:demon_slayer_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 28,
            name: 'Demon Slayer',
            points: 3,
            journalHandler: DEMON_SLAYER_JOURNAL,
            varps: demonSlayerVarps,
            onComplete: {
                // Silverlight on the scroll; the player keeps it
                questCompleteWidget: {
                    rewardText: ['Silverlight'],
                    itemId: gameId(SILVERLIGHT),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(ARIS, QUEST_ID, talkToAris),
        ...classicTalkHooks(PRYSIN, QUEST_ID, talkToPrysin),
        ...classicTalkHooks(ROVIN, QUEST_ID, talkToRovin),
        ...classicTalkHooks(TRAIBORN, QUEST_ID, talkToTraiborn),
        // The drain outside the palace kitchen, and the sewer below it: multilocs on varbit 2568
        { type: 'object_interaction', objectIds: 'rs:object/2843', options: 'search', walkTo: true, handler: searchDrain },
        { type: 'item_on_object', objectIds: 'rs:object/2843', itemIds: Object.keys(DRAIN_WATER), walkTo: true, handler: pourIntoDrain },
        { type: 'object_interaction', objectIds: 'rs:object/17431', options: 'take', walkTo: true, handler: takeSewerKey },
        { type: 'area_enter', areas: STONE_CIRCLE, handler: enterStoneCircle },
    ],
};
