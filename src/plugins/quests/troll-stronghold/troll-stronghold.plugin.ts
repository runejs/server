import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { Mood } from '@plugins/quests/mesanim';
import { givesHeirloom } from './burthorpe';
import { TROLL_STRONGHOLD_JOURNAL } from './journal';
import { GENERALS, POCKET_GUARDS, generalLosesKey, opensPrison, picksPocket, triesKeyOnCell, unlocksCell } from './prison';
import { THROUGH_THE_BARS, talkToEadgar, talkToGodric } from './prisoners';
import { CELL_KEYS, EADGAR, GODRIC, LAW_TALISMAN, PRISON_KEY, QUEST_ID, trollStrongholdVarps } from './stages';

const Loc = { prisonDoor: 3780, eadgarsCell: 3765, godricsCell: 3767, eadgarsPot: 3775 } as const;
const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const CELLS = [object(Loc.eadgarsCell), object(Loc.godricsCell)];

export default {
    pluginId: 'rs:troll_stronghold_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 125,
            name: 'Troll Stronghold',
            points: 1,
            journalHandler: TROLL_STRONGHOLD_JOURNAL,
            varps: trollStrongholdVarps,
            onComplete: {
                /** As on salmoneus.net's picture, kept on 8 November 2005 (Lost City's own note). UNVERIFIED (CB-107): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed\\nTroll Stronghold!',
                    rewardText: ['A Law Talisman'],
                    itemId: gameId(LAW_TALISMAN),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => givesHeirloom(player),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(GODRIC, QUEST_ID, talkToGodric, { approachRange: THROUGH_THE_BARS }),
        ...classicTalkHooks(EADGAR, QUEST_ID, talkToEadgar, { approachRange: THROUGH_THE_BARS }),
        { type: 'npc_death', npcs: GENERALS, handler: generalLosesKey },
        { type: 'npc_interaction', npcs: POCKET_GUARDS, options: 'pickpocket', walkTo: true, handler: picksPocket },
        { ...clicked, objectIds: object(Loc.prisonDoor), options: 'unlock', handler: opensPrison },
        { type: 'item_on_object', objectIds: object(Loc.prisonDoor), itemIds: PRISON_KEY, walkTo: true, handler: opensPrison },
        { ...clicked, objectIds: CELLS, options: 'unlock', handler: unlocksCell },
        { type: 'item_on_object', objectIds: CELLS, itemIds: Object.values(CELL_KEYS), walkTo: true, handler: triesKeyOnCell },
        {
            type: 'item_on_object',
            objectIds: object(Loc.eadgarsPot),
            walkTo: true,
            handler: async ({ player }: { player: Player }) => {
                await dialogue([player], [player => [Mood.neutral, `I'd better not mess around with Eadgar's stew!`]]);
                player.sendMessage("You decide to leave Eadgar's stew alone.");
            },
        },
    ],
};
