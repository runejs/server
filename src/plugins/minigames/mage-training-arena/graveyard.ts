import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { oneOf } from '@plugins/random-events/core/rewards';
import type { BonesSpell } from '@plugins/skills/magic/item-spell-rules';
import type { LandscapeObject } from '@runejs/filestore';
import { earn, lose, pointsOf } from './points';
import type { Room } from './rooms';

/**
 * The Creature Graveyard: bones out of piles, made fruit by Bones to Bananas or Peaches and put down the chutes, while bones fall from the
 * ceiling (Jagex's manual, article 2334, 9 December 2006; ticks, sounds and lines of an OSRS recording, 1757).
 */
const BANANA = 'rs:banana';
const PEACH = 'rs:peach';
/** Bananas in a basket, one to five. */
const BASKETS = [1, 2, 3, 4, 5].map(held => `rs:bananas_${held}`);
const FRUIT: Record<string, string> = { 'rs:bones_to_bananas': BANANA, 'rs:bones_to_peaches': PEACH };

/** The four kinds of bones, and the fruit each becomes (the 435's own window, 196, has the same numbers). */
export const BONES = [
    { pile: 10725, item: 'rs:animals_bones', fruit: 1 },
    { pile: 10726, item: 'rs:animals_bones:6905', fruit: 2 },
    { pile: 10727, item: 'rs:animals_bones:6906', fruit: 3 },
    { pile: 10728, item: 'rs:animals_bones:6907', fruit: 4 },
];
/** After so many a pile is of the next kind, and of the first after the last: 18 changes of 18 recorded. */
const FROM_ONE_PILE = 4;
export const CHUTE = 'rs:object/10735';
const PANEL = { widgetId: 196, points: 3 };

const GRABS = { movement: 827, sound: 'rs:sound/pick' };
const DEPOSITS = { movement: 832, sound: 'rs:sound/mta_deposit_fruit' };

/** "For every 16 bananas ... a water, nature, death or blood rune, a Graveyard Pizazz Point and 25 magic xp" (2334). */
const FRUIT_A_POINT = 16;
const EXPERIENCE_A_POINT = 25;
const RUNES = ['rs:water_rune', 'rs:nature_rune', 'rs:death_rune', 'rs:blood_rune'];
/** "If you do happen to die in the Creature Graveyard you will lose 10 Graveyard Pizazz points" (2334). */
const LOST_BY_DYING = 10;

/**
 * The bones that fall: forty at a time over the whole room, every ten ticks without fail (21 falls), each of four looks.
 *
 * UNVERIFIED (MTA-14): how often one falls on a player by intent: in 6 of the 21 falls there was one on the player's own tile, which forty tiles
 * of 1,600 do not give. And that one may step aside: who still stood there two ticks later was hit in the tick after, four times of four, and
 * who had gone was not, twice of twice; but "there is no way to prevent this damage" (2334). A film of 2006-07 of some minutes in there would
 * settle both.
 */
const FALLS_EVERY = 10;
const FALLS_AT_ONCE = 40;
const FALLS_WITHIN = { x: 3344, y: 9620, across: 40 };
const FALLS_ON_ONE_IN = 4;
const FALLING = { first: 520, last: 523, delay: 10 };
/** From four places, as recorded (OSRS 1757). There each reaches twenty tiles; the 435's packet has four bits for it, and a greater number silences it. */
const FALL_HEARD = {
    sound: 'rs:sound/mta_bonefall',
    at: [
        [3352, 9631],
        [3352, 9650],
        [3374, 9631],
        [3374, 9650],
    ],
    radius: 15,
} as const;
const HITS_IF_THERE_AFTER = 2;
const DAMAGE = 2;

const LEVEL = 1;

/** How much fruit each of those in the room has put down the chutes since they came in. */
const inside = new Map<Player, number>();
let falling = false;

const showPoints = (player: Player): void =>
    player.outgoingPackets.updateWidgetString(PANEL.widgetId, PANEL.points, pointsOf(player).graveyard.toLocaleString('en-US'));

/**
 * Two ticks on, one who still stands where a bone fell on them is hit in the next.
 *
 * UNVERIFIED (MTA-14): not with a box or a window open, which is ours, after the game's timers. Five of the recorded falls came with a box
 * up (OSRS 1757), none on the player's tile; one that did would settle it.
 */
const hitsWhoStays = async (player: Player, tile: Position): Promise<void> => {
    await schedule(HITS_IF_THERE_AFTER + 1);
    if (inside.has(player) && player.position.equals(tile) && !isDying(player) && !player.interfaceState.hasAnyOpen()) {
        dealDamage(player, { damage: DAMAGE, atOnce: true });
    }
};

const bonesFall = (): void => {
    const { x, y, across } = FALLS_WITHIN;
    const somewhere = (): Position => new Position(x + randomBetween(0, across - 1), y + randomBetween(0, across - 1), LEVEL);
    const aimed = [...inside.keys()].filter(() => randomBetween(1, FALLS_ON_ONE_IN) === 1).map(({ position }) => position.copy());
    const tiles = [...aimed, ...Array.from({ length: Math.max(0, FALLS_AT_ONCE - aimed.length) }, somewhere)];
    for (const tile of tiles) {
        const look = randomBetween(FALLING.first, FALLING.last);
        // All over the room, however far off: so the recorder was shown them
        inside.forEach((_, player) => player.outgoingPackets.sendStationaryGraphic(tile, look, 0, FALLING.delay));
    }
    const { instanceId } = activeWorld.globalInstance;
    for (const [soundX, soundY] of FALL_HEARD.at) {
        const { sound, radius } = FALL_HEARD;
        activeWorld.playLocationSound(new Position(soundX, soundY, LEVEL), instanceId, sound, 1, FALLS_WITHIN.across, radius);
    }
    for (const player of inside.keys()) {
        if (tiles.some(tile => tile.equals(player.position))) {
            void hitsWhoStays(player, player.position.copy());
        }
    }
};

const keepFalling = async (): Promise<void> => {
    if (falling) {
        return;
    }
    falling = true;
    while (inside.size > 0) {
        await schedule(FALLS_EVERY);
        bonesFall();
    }
    falling = false;
};

/** A pile that is of another kind than the map has it, and how many bones have gone since it became so. */
interface Pile {
    map: LandscapeObject;
    now: LandscapeObject;
    taken: number;
}
const piles = new Map<string, Pile>();

/** Makes a pile one of the next kind, for everybody. */
const becomeNext = (pile: Pile): void => {
    const world = activeWorld.globalInstance;
    const kind = BONES.findIndex(({ pile: id }) => id === pile.now.objectId);
    const next = { ...pile.map, objectId: BONES[(kind + 1) % BONES.length].pile };
    if (pile.now === pile.map) {
        world.hideGameObject(pile.map);
    } else {
        world.despawnGameObject(pile.now);
    }
    if (next.objectId === pile.map.objectId) {
        world.showGameObject(pile.map);
        pile.now = pile.map;
    } else {
        world.spawnGameObject(next);
        pile.now = next;
    }
    pile.taken = 0;
};

/** Grabs a bone off a pile, one for each click. */
export const grabBone = ({ player, object, position }: ObjectInteractionAction): void => {
    const kind = BONES.find(({ pile }) => pile === object.objectId);
    if (!kind || !inside.has(player)) {
        return;
    }
    if (!player.giveItem(kind.item)) {
        // As in the Enchanting Chamber, where it is recorded
        player.sendMessage('You have no space left in your inventory.');
        return;
    }
    player.playAnimation(GRABS.movement);
    player.playSound(GRABS.sound);
    const pile = piles.get(position.key) ?? { map: object, now: object, taken: 0 };
    piles.set(position.key, pile);
    pile.taken++;
    if (pile.taken === FROM_ONE_PILE) {
        becomeNext(pile);
    }
};

/** The fruit that so many of each kind of bone come to, as far as there is room for it. */
export const fruitOf = (bones: number[], room: number): number =>
    Math.min(
        room,
        bones.reduce((sum, count, kind) => sum + count * BONES[kind].fruit, 0),
    );

/**
 * Bones to Bananas, or Peaches, in the graveyard: every bone at once, into as much fruit as its kind gives.
 *
 * UNVERIFIED (MTA-15): that fruit there is no room for is lost. A recording of a full pack of the largest bones converted would settle it.
 */
export const convertBones = (player: Player, { spell, canCast, cast }: BonesSpell): boolean => {
    const fruit = FRUIT[spell];
    if (!fruit || !inside.has(player)) {
        return false;
    }
    if (!canCast()) {
        return true;
    }
    const { inventory } = player;
    const held = BONES.map(({ item }) => inventory.amount(item));
    if (held.every(count => count === 0)) {
        player.sendMessage("You aren't holding any bones!");
        return true;
    }
    BONES.forEach(({ item }, kind) => {
        for (let bone = 0; bone < held[kind]; bone++) {
            player.removeFirstItem(item);
        }
    });
    cast();
    for (let made = fruitOf(held, inventory.items.filter(item => !item).length); made > 0; made--) {
        player.giveItem(fruit);
    }
    return true;
};

/** Points for fruit put in on top of what one had put in before: what is left over counts for the next time (ten deposits of ten recorded). */
export const pointsBetween = (before: number, after: number): number =>
    Math.floor(after / FRUIT_A_POINT) - Math.floor(before / FRUIT_A_POINT);

/** Puts all one's fruit down a chute. */
export const depositFruit = (player: Player): void => {
    const before = inside.get(player);
    if (before === undefined) {
        return;
    }
    let put = 0;
    for (const fruit of [BANANA, PEACH]) {
        while (player.removeFirstItem(fruit) !== -1) {
            put++;
        }
    }
    if (put === 0) {
        void dialogue([player], [text => `You don't have any bananas or peaches to deposit.`]);
        return;
    }
    player.playAnimation(DEPOSITS.movement);
    player.playSound(DEPOSITS.sound);
    inside.set(player, before + put);
    const points = pointsBetween(before, before + put);
    if (points === 0) {
        return;
    }
    earn(player, 'graveyard', points);
    showPoints(player);
    player.skills.addExp('magic', points * EXPERIENCE_A_POINT);
    for (let point = 0; point < points; point++) {
        giveOrDrop(player, { itemId: gameId(oneOf(RUNES)), amount: 1 });
    }
    const runes = points === 1 ? 'a rune' : `${points} runes`;
    void dialogue([player], [text => `Congratulations - you've been awarded ${runes} and extra magic XP.`]);
};

export const GRAVEYARD: Room = {
    kind: 'graveyard',
    name: 'Creature Graveyard',
    portal: 'rs:object/10781',
    level: 15,
    areas: [{ x: 3328, y: 9600, w: 64, h: 64, level: LEVEL }],
    out: new Position(3365, 3318, 0),
    leaves: [...BONES.map(({ item }) => item), BANANA, PEACH],
    empties: Object.fromEntries(BASKETS.map(filled => [filled, 'rs:basket'])),
    notWith: {
        // Whatever can be buried is a bone; and bananas in a basket are bananas
        isOne: itemId =>
            [BANANA, PEACH, ...BASKETS].some(fruit => gameId(fruit) === itemId) ||
            (findItem(itemId)?.metadata?.prayerBuryXp ?? null) !== null,
        called: 'any bones, bananas or peaches',
    },
    begin: player => {
        inside.set(player, 0);
        player.teleport(new Position(3363, 9639, LEVEL));
        player.interfaceState.openScreenOverlayWidget(PANEL.widgetId);
        showPoints(player);
        void keepFalling();
    },
    showPoints,
    has: player => inside.has(player),
    end: player => {
        inside.delete(player);
        player.interfaceState.closeScreenOverlayWidget(PANEL.widgetId);
    },
    dies: player => lose(player, 'graveyard', LOST_BY_DYING),
};
