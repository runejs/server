import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { INK, MUSHROOM } from '@plugins/quests/the-golem/stages';
import { talkToBadden } from './badden';
import { talkToDaveAtDoor, talkToDaveInPassage } from './dave';
import { demonDies, demonsTurn } from './demon';
import { demonGoesHome, enterDoor, leavesRoom } from './entrance';
import { talkToGolem } from './golem';
import { STORM_JOURNAL } from './journal';
import { KILNS, lookInKiln, readBook } from './kilns';
import { talkToMatthew } from './matthew';
import { TEMPLE, UZER, isInTemple, isInUzer } from './outside';
import { talkToReen } from './reen';
import { REWARD_XP, choosesSkill, chosenIn, rewardLines } from './reward';
import { chant } from './ritual';
import { inRoom } from './room';
import { AGRITH_NAAR, CLOSING_PORTAL, LOOKS, type Name, PORTAL } from './scenes';
import { songOfTheStorm } from './song';
import { BLACK_SILVERLIGHT, BOOK, QUEST_ID, SIGIL, SILVERLIGHT, Stage, stageOf, stormVarps } from './stages';
import { haveArrived } from './walks-off';
import { talkInRoom } from './wizards';

/**
 * Whoever comes and goes by the quest's varbits is clicked on by the key he then has, and stands in the world by another: Reen in Al Kharid and
 * in Uzer, Dave at the door and in the passage.
 */
const REEN = ['rs:unnamed_2897', 'rs:unnamed_2898', 'rs:father_reen'];
const BADDEN = ['rs:unnamed_2901', 'rs:father_badden'];
const DAVE = ['rs:unnamed_2908', 'rs:unnamed_2922', 'rs:evil_dave:2910'];
const IN_THE_PASSAGE = 'rs:unnamed_2922';
const GOLEM = ['rs:unnamed_1907', 'rs:clay_golem'];
const DOOR = 'rs:object/6310';

/** What the black ink of the mushrooms dyes. */
const DYES = { 'rs:desert_shirt': 'rs:black_desert_shirt', 'rs:desert_robe': 'rs:black_desert_robe' } as const;

const swaps = (player: Player, from: string, to: string): boolean => {
    const slot = player.inventory.findIndex(from);
    if (slot === -1) {
        return false;
    }
    const item = { itemId: gameId(to), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
    return true;
};

/** 572 t767, 3333 t1779: at once, without a movement or a sound. */
const stainsSword: itemOnItemActionHandler = async ({ player }) => {
    if (player.removeFirstItem(MUSHROOM) !== -1 && swaps(player, SILVERLIGHT, BLACK_SILVERLIGHT)) {
        await dialogue([player], [item => [BLACK_SILVERLIGHT, `You slice the mushroom with Silverlight, and it stains the blade black.`]]);
    }
};

/** UNVERIFIED (CQ-110 l): that the vial is left, and that nothing is said. tip.it (22 September 2006) says only that it can be done. */
const dyes =
    (from: keyof typeof DYES): itemOnItemActionHandler =>
    ({ player }) => {
        if (swaps(player, INK, 'rs:vial')) {
            swaps(player, from, DYES[from]);
        }
    };

const talksWithAnyOfThem = (name: Name) =>
    inRoom(name, async (room, npc) => {
        if (stageOf(room.player) === Stage.demonDead) {
            await choosesSkill(room.player, true);
        }
        await (name === 'matthew' ? talkToMatthew(room, npc) : talkInRoom(room, name, npc));
    });

const loggedIn = (player: Player): void => {
    demonGoesHome(player);
    haveArrived(player);
    songOfTheStorm(player);
    void isInTemple(player);
    void isInUzer(player);
};

export default {
    pluginId: 'rs:shadow_of_the_storm_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 110,
            name: 'Shadow of the Storm',
            points: 1,
            journalHandler: STORM_JOURNAL,
            varps: stormVarps,
            onComplete: {
                questCompleteWidget: {
                    title: 'You have completed Shadow of the Storm!',
                    pointsText: '1 quest point',
                    rewardText: rewardLines,
                    // As on salmoneus.net's screenshot, kept 11 March 2007, and OSRS 3333, t2499
                    itemId: gameId(SIGIL),
                    modelZoom: 260,
                    // 572 t1434
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.addExp(chosenIn(player), REWARD_XP),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(REEN, QUEST_ID, talkToReen),
        ...classicTalkHooks(BADDEN, QUEST_ID, talkToBadden),
        ...classicTalkHooks(DAVE, QUEST_ID, action =>
            action.npc.key === IN_THE_PASSAGE ? talkToDaveInPassage(action) : talkToDaveAtDoor(action),
        ),
        { type: 'npc_interaction', npcs: GOLEM, options: 'talk-to', walkTo: true, first: true, handler: talkToGolem },
        ...(Object.keys(LOOKS) as Name[]).map(name => ({
            type: 'npc_interaction',
            npcs: [...LOOKS[name]],
            options: 'talk-to',
            walkTo: true,
            first: true,
            handler: talksWithAnyOfThem(name),
        })),
        { type: 'object_interaction', objectIds: DOOR, options: 'enter', walkTo: true, first: true, handler: enterDoor },
        {
            type: 'object_interaction',
            objectIds: [`rs:object/${PORTAL.id}`, `rs:object/${CLOSING_PORTAL}`],
            options: 'enter',
            walkTo: true,
            first: true,
            handler: leavesRoom,
        },
        ...KILNS.map((objectIds, kiln) => ({
            type: 'object_interaction',
            objectIds,
            options: 'look-in',
            walkTo: true,
            handler: lookInKiln(kiln),
        })),
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BOOK, options: 'read', handler: readBook },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: SIGIL, options: 'chant', handler: chant },
        { type: 'item_on_item', items: [{ item1: MUSHROOM, item2: SILVERLIGHT }], handler: stainsSword },
        { type: 'item_on_item', items: [{ item1: INK, item2: 'rs:desert_shirt' }], handler: dyes('rs:desert_shirt') },
        { type: 'item_on_item', items: [{ item1: INK, item2: 'rs:desert_robe' }], handler: dyes('rs:desert_robe') },
        { type: 'npc_attack', npcs: AGRITH_NAAR, handler: demonsTurn },
        { type: 'npc_dying', npcs: AGRITH_NAAR, handler: demonDies },
        { type: 'area_enter', areas: TEMPLE, handler: ({ player }: { player: Player }) => void isInTemple(player) },
        { type: 'area_enter', areas: UZER, handler: ({ player }: { player: Player }) => void isInUzer(player) },
        { type: 'player_init', handler: ({ player }: { player: Player }) => loggedIn(player) },
    ],
};
