import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { oneOf } from '@plugins/random-events/core/rewards';
import type { ItemSpell } from '@plugins/skills/magic/item-spell-rules';
import { earn, pointsOf } from './points';
import type { Room } from './rooms';

/**
 * The Enchanting Chamber: shapes from the piles in its corners become orbs under any enchantment, and the orbs go down the hole in the middle
 * (Jagex's manual, article 2334, 9 December 2006; ticks, sounds and lines of an OSRS recording, 1757).
 *
 * "Dragonstones do not count as shapes, and the bonus for the tenth item will be given even if you enchant the incorrect shape" (the RuneScape
 * wiki, 24 November 2007).
 *
 * UNVERIFIED (MTA-9): that the shapes towards each tenth and the orbs towards each twentieth are counted from one's coming in; and that
 * nothing is said as the runes are given, which in OSRS come as one leaves since 8 May 2024. A film of 2006-07 of twenty orbs put down the
 * hole would settle it.
 */
export const ORB = 'rs:orb:6902';
const DRAGONSTONE = 'rs:dragonstone:6903';
export const HOLE = 'rs:object/10803';
const GUARDIAN = 'rs:enchantment_guardian';

interface Shape {
    item: string;
    name: string;
    pile: string;
    /** Its picture in the corner of the screen. */
    picture: number;
}
export const SHAPES: Shape[] = [
    { item: 'rs:cube', name: 'cube', pile: 'rs:object/10799', picture: 4 },
    { item: 'rs:cylinder', name: 'cylinder', pile: 'rs:object/10800', picture: 5 },
    { item: 'rs:pentamid', name: 'pentamid', pile: 'rs:object/10802', picture: 6 },
    { item: 'rs:icosahedron', name: 'icosahedron', pile: 'rs:object/10801', picture: 7 },
];
const PANEL = { widgetId: 195, points: 3 };

/**
 * What each enchantment gives in here: "you will receive less magic experience" (the RuneScape wiki, 24 November 2007), "slightly reduced" to
 * Jagex. The numbers are the OSRS wiki's of 13 September 2023, before a change of 8 May 2024 gave all of it.
 */
export const LEVELS: Record<string, { level: number; experience: number }> = {
    'rs:enchant_level1': { level: 1, experience: 14 },
    'rs:enchant_level2': { level: 2, experience: 28 },
    'rs:enchant_level3': { level: 3, experience: 45 },
    'rs:enchant_level4': { level: 4, experience: 50.5 },
    'rs:enchant_level5': { level: 5, experience: 58.5 },
    'rs:enchant_level6': { level: 6, experience: 72.5 },
};

const BONUS_EVERY = 10;
const FOR_BONUS_SHAPE = 1;
const RUNES_EVERY = 20;
const RUNES = ['rs:cosmic_rune', 'rs:blood_rune', 'rs:death_rune'];
const RUNES_AT_ONCE = 3;

/** The bonus is another shape's every so often: four times 40 ticks between five changes recorded, and never the same shape twice running. */
const SHAPE_CHANGES_EVERY = 40;

const PICKS_UP = { animation: 827, sound: 'rs:sound/pick' };
const DEPOSITS = { animation: 832, sound: 'rs:sound/mta_deposit_orb' };

interface Visit {
    shapes: number;
    orbs: number;
}
const visits = new Map<Player, Visit>();
let bonus = SHAPES[0];
let changing = false;

const showPoints = (player: Player): void =>
    player.outgoingPackets.updateWidgetString(PANEL.widgetId, PANEL.points, pointsOf(player).enchantment.toLocaleString('en-US'));

const showBonus = (player: Player): void =>
    SHAPES.forEach(shape => player.outgoingPackets.toggleWidgetVisibility(PANEL.widgetId, shape.picture, shape !== bonus));

/** Has the bonus change for as long as there is anybody in the chamber. */
const keepChanging = async (): Promise<void> => {
    if (changing) {
        return;
    }
    changing = true;
    while (visits.size > 0) {
        await schedule(SHAPE_CHANGES_EVERY);
        const others = SHAPES.filter(shape => shape !== bonus);
        bonus = others[randomBetween(0, others.length - 1)];
        activeWorld.npcList.find(npc => npc?.exists && npc.key === GUARDIAN)?.say(`The bonus shape has changed to the ${bonus.name}.`);
        [...visits.keys()].forEach(showBonus);
    }
    changing = false;
};

/** The points for a shape: its own, the level's with every tenth, and one more for the shape that has the bonus (Jagex's table). */
export const pointsForShape = (level: number, { tenth, hasBonus }: { tenth: boolean; hasBonus: boolean }): number =>
    1 + (tenth ? level : 0) + (hasBonus ? FOR_BONUS_SHAPE : 0);
/** And for a dragonstone, whichever it is. */
export const pointsForDragonstone = (level: number): number => 2 * level;

/** An enchantment cast on something in the chamber: a shape or one of its dragonstones becomes an orb. */
export const enchantShape = (player: Player, { spell, item, slot, canCast, cast }: ItemSpell): boolean => {
    const enchantment = LEVELS[spell];
    const visit = visits.get(player);
    if (!enchantment || !visit) {
        return false;
    }
    if (item.itemId === gameId(ORB)) {
        player.sendMessage('You cannot convert the orbs.');
        return true;
    }
    const shape = SHAPES.find(each => gameId(each.item) === item.itemId);
    const dragonstone = item.itemId === gameId(DRAGONSTONE);
    if (!shape && !dragonstone) {
        return false;
    }
    if (!canCast()) {
        return true;
    }
    const { level, experience } = enchantment;
    player.inventory.set(slot, { itemId: gameId(ORB), amount: 1 });
    cast({ experience });
    if (dragonstone) {
        earn(player, 'enchantment', pointsForDragonstone(level));
        showPoints(player);
        return true;
    }
    visit.shapes++;
    const hasBonus = shape === bonus;
    earn(player, 'enchantment', pointsForShape(level, { tenth: visit.shapes % BONUS_EVERY === 0, hasBonus }));
    if (hasBonus) {
        // UNVERIFIED (MTA-10): one point's wording: recorded is "You get 16 bonus points!", for the 2 of today in a world of eightfold points
        player.sendMessage(`You get ${FOR_BONUS_SHAPE} bonus point!`);
    }
    showPoints(player);
    return true;
};

/** Takes a shape from a pile, one for each click. */
export const takeShape = (player: Player, pile: string): void => {
    const shape = SHAPES.find(each => each.pile === pile);
    if (!shape || !visits.has(player)) {
        return;
    }
    if (!player.giveItem(shape.item)) {
        player.sendMessage('You have no space left in your inventory.');
        return;
    }
    player.playAnimation(PICKS_UP.animation);
    player.playSound(PICKS_UP.sound);
};

/** Puts orbs down the hole: all of them, or the one used on it. "For every 20 spheres" there are three runes of one kind (2334). */
export const depositOrbs = (player: Player, atMost: number = Number.POSITIVE_INFINITY): void => {
    const visit = visits.get(player);
    if (!visit) {
        return;
    }
    let put = 0;
    while (put < atMost && player.removeFirstItem(ORB) !== -1) {
        put++;
    }
    if (put === 0) {
        // UNVERIFIED (MTA-10): in the pattern of the graveyard's own box, which is recorded; this one is not
        void dialogue([player], [text => `You don't have any orbs to deposit.`]);
        return;
    }
    player.playAnimation(DEPOSITS.animation);
    player.playSound(DEPOSITS.sound);
    const sets = Math.floor((visit.orbs + put) / RUNES_EVERY) - Math.floor(visit.orbs / RUNES_EVERY);
    visit.orbs += put;
    for (let set = 0; set < sets; set++) {
        giveOrDrop(player, { itemId: gameId(oneOf(RUNES)), amount: RUNES_AT_ONCE });
    }
};

export const CHAMBER: Room = {
    kind: 'enchantment',
    // So the line on coming in has it (recorded), where the Entrance Guardian calls it the Enchanting Chamber
    name: 'Enchantment Chamber',
    portal: 'rs:object/10779',
    level: 7,
    areas: [{ x: 3328, y: 9600, w: 64, h: 64, level: 0 }],
    out: new Position(3361, 3318, 0),
    leaves: [...SHAPES.map(({ item }) => item), ORB, DRAGONSTONE],
    begin: player => {
        visits.set(player, { shapes: 0, orbs: 0 });
        player.teleport(new Position(3373, 9640, 0));
        player.interfaceState.openScreenOverlayWidget(PANEL.widgetId);
        showPoints(player);
        showBonus(player);
        void keepChanging();
    },
    showPoints,
    has: player => visits.has(player),
    end: player => {
        visits.delete(player);
        player.interfaceState.closeScreenOverlayWidget(PANEL.widgetId);
    },
};
