import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { areaContains } from '@engine/world/map/area';
import { setDropRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { CARTS_LEVEL, cartsRun } from './carts';
import { searchChiselCrate } from './chisel-crate';
import { WOOL, cutCrystal, keyInLargeDoor, onCrystal, openLargeDoor, stringShard, throughDaythsDoor } from './crystals';
import { DAYTH, FADED, daythIsBeaten, daythIsHit } from './dayth';
import { dropFungus, pickFungus, takenFromTheMine } from './fungus';
import { HAUNTED_MINE_JOURNAL } from './journal';
import { takeKey } from './key';
import { GHOSTS_CORNER, ghostRises, goDown, goUp, keyInValve, turnValve } from './lift';
import { BOARD, LEVER_IDS, checkBoard, fungusIntoCart, pullLever, searchCart, startCart } from './points';
import { sleepersWake, takePickaxe } from './sleepers';
import { CRYSTAL_KEY, GLOWING_FUNGUS, QUEST_ID, SALVE_SHARD, THE_MINE, ZEALOTS_KEY, inTheMine, mineVarps } from './stages';
import { LADDERS, TUNNELS, climbLadder, climbOverCart, crawl, walkDown, walkIn, walkOut, walkUp } from './ways';
import { pickZealotsPocket, talkToZealot } from './zealot';

const ZEALOT = 'rs:zealot';
const STRENGTH_XP = 22000;

const Thing = {
    pathCart: 4918,
    entrance: 4919,
    exit: 4923,
    valve: 4924,
    fungus: [4932, 4933],
    lift: [4937, 4938, 4940],
    floodedLift: 4942,
    board: 4949,
    darkStairs: 4971,
    footOfStairs: [4972, 4973],
    cart: 4974,
    daythsDoor: 4962,
    largeDoors: [4963, 4964],
    crystals: [4926, 4927, 4928],
    chiselCrate: 4975,
} as const;

const refs = (ids: number | readonly number[]) => [ids].flat().map(id => `rs:object/${id}` as const);

/** `waits` where the script holds a player who has just walked up a tick more (p_arrivedelay). */
const click = (
    ids: number | readonly number[],
    options: string,
    handler: objectInteractionActionHandler,
    waits = false,
): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: refs(ids),
    options,
    walkTo: true,
    scriptArriveDelay: waits,
    handler,
});

const idsOf = (table: Record<number, unknown>): number[] => Object.keys(table).map(Number);
const inward = idsOf(TUNNELS).filter(id => !TUNNELS[id].out);
const outward = idsOf(TUNNELS).filter(id => TUNNELS[id].out);

setDropRule('haunted mine fungus', dropFungus);

/** What goes on by itself, for as long as anybody is there. */
const WATCHED = [{ area: CARTS_LEVEL, watch: cartsRun }, ...sleepersWake];

export default {
    pluginId: 'rs:haunted_mine_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 74,
            name: 'Haunted Mine',
            points: 2,
            journalHandler: HAUNTED_MINE_JOURNAL,
            varps: mineVarps,
            onComplete: {
                questCompleteWidget: {
                    // salmoneus.net's screenshot of 14 March 2007 has a third line, "Access to Tarn's lair", which is younger than our cache
                    rewardText: ['22,000 Strength XP'],
                    itemId: gameId('rs:salve_amulet'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.addExp('strength', STRENGTH_XP),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(ZEALOT, QUEST_ID, talkToZealot),
        { type: 'npc_interaction', npcs: ZEALOT, options: 'pickpocket', walkTo: true, handler: pickZealotsPocket },
        // In, out and between its maps
        click(Thing.pathCart, 'climb over', climbOverCart),
        click(inward, 'crawl down', crawl, true),
        click(outward, 'crawl through', crawl, true),
        ...idsOf(LADDERS).map(id => click(id, ['climb-down', 'climb-up'][id % 2 ? 0 : 1], climbLadder, true)),
        click(Thing.entrance, 'walk-down', walkIn),
        click(Thing.exit, 'walk-up', walkOut),
        click(Thing.darkStairs, 'walk-down', walkDown),
        click(Thing.footOfStairs, 'walk-up', walkUp),
        ...WATCHED.map(({ area, watch }) => ({ type: 'area_enter' as const, areas: area, handler: watch })),
        // Whoever logs in down there has not stepped into it
        {
            type: 'player_init',
            handler: ({ player }: { player: Player }) => {
                for (const { area, watch } of WATCHED) {
                    if (areaContains(area, player.position)) {
                        void watch();
                    }
                }
            },
        },
        { type: 'npc_interaction', npcs: 'rs:iron_pickaxe', options: 'take', walkTo: true, handler: takePickaxe },
        // The fungus
        click(Thing.fungus, 'pick', pickFungus),
        {
            type: 'area_leave',
            areas: THE_MINE,
            handler: ({ player, to }: { player: Player; to: Parameters<typeof inTheMine>[0] }) => {
                if (!inTheMine(to)) {
                    takenFromTheMine(player);
                }
            },
        },
        { type: 'player_death_rules', handler: ({ player }: { player: Player }) => takenFromTheMine(player) },
        // The points
        click(LEVER_IDS, 'pull', pullLever),
        click(Thing.board, 'check', checkBoard),
        { type: 'button', widgetId: BOARD.widgetId, buttonIds: BOARD.start, handler: startCart },
        { type: 'item_on_object', objectIds: refs(Thing.cart), itemIds: GLOWING_FUNGUS, walkTo: true, handler: fungusIntoCart },
        click(Thing.cart, 'search', searchCart),
        // The lift
        click(Thing.valve, 'turn', turnValve),
        { type: 'item_on_object', objectIds: refs(Thing.valve), itemIds: ZEALOTS_KEY, walkTo: true, handler: keyInValve },
        { type: 'area_enter', areas: GHOSTS_CORNER, handler: ghostRises },
        click(Thing.lift, 'go down in', goDown),
        // It stands in the water, where nobody walks up to it: clicked from the bank (Lost City's aploc1)
        { ...click(Thing.floodedLift, 'go up in', goUp), approachRange: 10 },
        // Treus Dayth
        click(Thing.daythsDoor, 'open', throughDaythsDoor),
        { type: 'npc_interaction', npcs: 'rs:innocent_looking_key', options: 'take', walkTo: true, handler: takeKey },
        { type: 'combat_hit', npcs: DAYTH, targets: 'npc', handler: daythIsHit },
        // An arrow that was on its way as he faded may be the last
        { type: 'npc_defeat', npcs: [DAYTH, FADED], handler: daythIsBeaten },
        // The crystals
        click(Thing.chiselCrate, 'search', searchChiselCrate),
        click(Thing.largeDoors, 'open', openLargeDoor),
        { type: 'item_on_object', objectIds: refs(Thing.largeDoors), itemIds: CRYSTAL_KEY, walkTo: true, handler: keyInLargeDoor },
        click(Thing.crystals, 'cut', cutCrystal),
        { type: 'item_on_object', objectIds: refs(Thing.crystals), walkTo: true, handler: onCrystal },
        { type: 'item_on_item', items: [{ item1: SALVE_SHARD, item2: WOOL }], handler: stringShard },
    ],
};
