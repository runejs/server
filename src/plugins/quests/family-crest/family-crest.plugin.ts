import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToAvan } from './avan';
import { talkToBoot } from './boot';
import { talkToCaleb } from './caleb';
import { CHRONOZON, chronozonIsBeaten, chronozonIsHit } from './chronozon';
import { joinPieces } from './crest';
import { talkToDimintheis } from './dimintheis';
import { ANTIPOISON, antipoisonOnJohnathon, talkToJohnathon } from './johnathon';
import { FAMILY_CREST_JOURNAL } from './journal';
import { DOORS, LEVER_IDS, openDoor, pullLever, showLevers } from './mine';
import { PIECES, QUEST_ID, STEEL_GAUNTLETS, crestVarps, update } from './stages';

const JOHNATHON = 'rs:johnathon';

const click = (ids: number[], options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}` as const),
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:family_crest_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 61,
            name: 'Family Crest',
            points: 1,
            journalHandler: FAMILY_CREST_JOURNAL,
            varps: crestVarps,
            onComplete: {
                questCompleteWidget: {
                    // salmoneus.net's screenshot, kept 8 November 2007; Lost City has "Some Steel Gauntlets" and "Gauntlet Skill Imbues"
                    rewardText: ['Steel Gauntlets', 'A skill imbue for the gauntlets'],
                    itemId: gameId(STEEL_GAUNTLETS),
                    // UNVERIFIED (CQ-105): the size, Lost City's; and the jingle, one of the game's three
                    modelZoom: 250,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    update(player, { blasts: [], northRoomUp: false, northUp: false, southUp: false });
                    showLevers(player);
                    giveOrDrop(player, { itemId: gameId(STEEL_GAUNTLETS), amount: 1 });
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:dimintheis', QUEST_ID, talkToDimintheis),
        ...classicTalkHooks('rs:caleb', QUEST_ID, talkToCaleb),
        ...classicTalkHooks('rs:man:663', QUEST_ID, talkToAvan),
        ...classicTalkHooks('rs:boot', QUEST_ID, talkToBoot),
        ...classicTalkHooks(JOHNATHON, QUEST_ID, talkToJohnathon),
        { type: 'item_on_npc', npcs: JOHNATHON, itemIds: ANTIPOISON, walkTo: true, handler: antipoisonOnJohnathon },
        {
            type: 'item_on_item',
            items: PIECES.flatMap((item1, at) => PIECES.slice(at).map(item2 => ({ item1, item2 }))),
            handler: joinPieces,
        },
        // The mine
        click(LEVER_IDS, 'pull', pullLever),
        click(Object.keys(DOORS).map(Number), 'open', openDoor),
        { type: 'player_init', handler: ({ player }: { player: Player }) => showLevers(player) },
        // Chronozon
        { type: 'combat_hit', npcs: CHRONOZON, targets: 'npc', handler: chronozonIsHit },
        { type: 'npc_defeat', npcs: CHRONOZON, handler: chronozonIsBeaten },
    ],
};
