import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';
import { isPraying } from '@plugins/combat/prayer/prayers';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Item, Stage, comesTo, hasOne, isDone, stageOf } from './stages';

/** The trolls' storeroom: its key, its door, what its guards do to whom they see, and the goutweed. quest_eadgar.rs2. */

/** What the kitchen's drawers have for whoever has Burntmeat's word of it, and nobody else (the drawers are world/trollheim's). */
export const findsInDrawer = (player: Player): string => {
    if (stageOf(player) !== Stage.gaveFakeMan || hasOne(player, Item.key)) {
        return "You don't find anything.";
    }
    if (!player.giveItem({ itemId: gameId(Item.key), amount: 1 })) {
        return "You open the fake bottom of the drawer and see a key, but don't have space to take it.";
    }
    return 'You open the fake bottom of the drawer and find the storeroom key.';
};

const LEAF = 3811;
const isOpenTo = (player: Player): boolean => isDone(player) || stageOf(player) >= Stage.unlockedStoreroom;
/** From within to anybody, or who came in behind another would be shut in. Whose it is once is theirs for good. */
export const opensStoreroom: objectInteractionActionHandler = async ({ player, object }) => {
    const fromWithin = onDoorAxis(player, object);
    if (!fromWithin && !isOpenTo(player)) {
        if (stageOf(player) !== Stage.gaveFakeMan || !takeOne(player, Item.key)) {
            player.sendMessage('You need to find the right key to open this door.');
            return;
        }
        comesTo(player, Stage.unlockedStoreroom);
        player.sendMessage('You unlock the door.');
    }
    await walkThroughDoor(player, object, LEAF, fromWithin);
};

const ROOM = { west: 2850, south: 10074, east: 2869, north: 10092 };
const isInStoreroom = ({ position: { x, y, level } }: Player): boolean =>
    level === 0 && x >= ROOM.west && x <= ROOM.east && y >= ROOM.south && y <= ROOM.north;

/**
 * Thrown a club at and put back to the start, in the little room behind the door. The words are both games'; what is seen and heard, and
 * when, Lost City's, who has it of two films (kovUX7iTHIw and Kt5WcY9qP0g).
 *
 * UNVERIFIED (CB-115): the ticks: that the club strikes two after it is thrown, and that they come to themselves one after that. Her note has
 * the films a tick slower than she had thought. One of them, a picture a tick, settles it.
 */
const THROWS = 1259;
const CLUB = { graphic: 290, sound: 'rs:sound/throw_club' };
const CLUB_FLIES = { startHeight: 40, endHeight: 36, delay: 41, slope: 15, length: 5, offset: 11, step: 5 };
const STRIKES_AFTER = 2;
const FALLS = 1258;
const STRUCK = 'rs:sound/rock_impact';
/** The quest's own dark: a black model that opens over the view by itself (widget 115, animation 1255). */
const DARK = 115;
/** "The rocks hit 0-6 damage. Protect from Missiles blocks the damage but doesn't prevent getting kicked out" (RuneScape wiki, 1 January 2007). */
const HURTS_UP_TO = 6;
const COMES_TO_AT = new Position(2865, 10088, 0);
const STUNNED = { id: 291, delay: 0, height: 124 };
const STUNNED_SOUND = 'rs:sound/stun_all';

const beingThrown = new WeakSet<Player>();

export const isThrownOut = async (guard: Npc, player: Player, cry: string): Promise<void> => {
    if (beingThrown.has(player) || isDying(player)) {
        return;
    }
    beingThrown.add(player);
    let dark: ReturnType<Player['interfaceState']['coverScreen']> | undefined;
    const isStillHere = async (ticks: number): Promise<boolean> => {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.SOFT });
        return !isDying(player) && isInStoreroom(player);
    };
    try {
        player.interfaceState.closeAllSlots();
        guard.say(cry);
        guard.playAnimation(THROWS);
        fireProjectile(guard, player, CLUB.graphic, flightDistance(guard, player), CLUB_FLIES);
        player.playSound(CLUB.sound);
        if (!(await isStillHere(STRIKES_AFTER))) {
            return;
        }
        dark = player.interfaceState.coverScreen(DARK);
        player.playSound(STRUCK);
        player.playAnimation(FALLS);
        dealDamage(player, { damage: isPraying(player, 'protect_from_missiles') ? 0 : randomBetween(0, HURTS_UP_TO), atOnce: true });
        if (!(await isStillHere(1))) {
            return;
        }
        player.teleport(COMES_TO_AT.copy());
        player.playGraphics(STUNNED);
        player.playSound(STUNNED_SOUND);
        await isStillHere(1);
    } catch {
        // Gone from the world: they come back where they stood
    } finally {
        beingThrown.delete(player);
        if (dark && player.interfaceState.isCoveredBy(dark)) {
            player.interfaceState.uncoverScreen();
        }
    }
};

/** Whoever stands on one of these tiles is seen by the guard who looks that way. */
export const looksOut = (guard: Npc, sees: readonly { x: number; y: number }[]): void => {
    const { position, instance } = guard;
    for (const player of activeWorld.findNearbyPlayers(position, 2 * sees.length + 1, instance.instanceId)) {
        const { x, y, level } = player.position;
        if (level === position.level && sees.some(tile => tile.x === x && tile.y === y)) {
            void isThrownOut(guard, player, '!');
        }
    }
};

const SLEEPER = 'rs:guard:1150';
const SLEEPER_WITHIN = 5;
/** One herb for each time one gets there: the sleeper wakes at it, as the box is clicked away or walked off from. */
export const searchesGoutweed: objectInteractionActionHandler = async ({ player }) => {
    if (beingThrown.has(player)) {
        return;
    }
    giveOrDrop(player, { itemId: gameId(Item.goutweed), amount: 1 });
    await dialogue([player], [item => [Item.goutweed, `You've found some goutweed!`, { scale: 225 }]]);
    const sleeper = player.inWorld && isInStoreroom(player) ? npcNear(player, SLEEPER, SLEEPER_WITHIN) : undefined;
    if (sleeper) {
        sleeper.face(player.position);
        await isThrownOut(sleeper, player, 'Hm?');
    }
};
