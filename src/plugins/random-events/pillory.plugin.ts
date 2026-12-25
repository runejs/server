import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';
import * as data from '../../../data/config/random-events.json';
import { addRandomEvent } from './core/events';
import { giftFor, oneOf } from './core/rewards';
import { type Stay, roomEvent, stayIn, things } from './core/rooms';

/**
 * The pillory, where a guard locks up a thief: one of nine cages, in Varrock, Seers' Village and Yanille, before everybody's eyes. The
 * lock is picked by the key of its shape, three times over; a wrong one begins it all again with a lock more, five at most, and fifteen
 * seconds to wait (Jagex's article, 2 November 2006). A tramp throws tomatoes meanwhile.
 *
 * The tramp's throws, the sounds, the words and the ticks at the end are recorded in OSRS (559, 1108 and 1840); the window and its four
 * shapes, locks and keys, are the cache's. The rewards are the RuneScape wiki's (9 April 2007), with the OSRS wiki's odds.
 *
 * Whoever passes may pelt the prisoner as well (items/rotten-tomatoes.plugin.ts).
 *
 * UNVERIFIED (MR-73): what the guard says as he comes, which is OSRS's; and what one is told who comes to the lock too soon. That a
 * wrong key has the keys swing faster (RuneHQ, 28 May 2006) is not built. A film of any would settle it.
 */
const KEY = 'pillory';
const GUARD = 'rs:pillory_guard';
const TRAMPS = ['rs:tramp:2792', 'rs:tramp:2793', 'rs:tramp:2794'];

const CAGES = [
    ...[3226, 3228, 3230].map(x => new Position(x, 3407, 0)),
    ...[2681, 2683, 2685].map(x => new Position(x, 3489, 0)),
    ...[2604, 2606, 2608].map(x => new Position(x, 3105, 0)),
];

const LOCKS_AT_FIRST = 3;
const MOST_LOCKS = 5;
const WAIT_TICKS = 25;

const WINDOW = 189;
const LOCK_SHAPE = 2;
const KEYS_IN = [3, 4, 5];
const BUTTONS = [6, 7, 8];
/** Along the top, a lock with its bolt each. The window shows as many open as the varp says. */
const LOCKS = [9, 10, 11, 12, 13, 14];
const BOLTS = [15, 16, 17, 18, 19, 20];
const OPEN_VARP = 531;
/** Off the screen, for a lock there is not: the client hides whole layers only, and these are models. */
const AWAY = 1000;
const Seq = { BOLT_SHUT: 4135, BOLT_OPEN: 4134, THROWS: 385 };
/** The four shapes: the lock for each, and its key. */
const SHAPES = [0, 1, 2, 3].map(shape => ({ lock: 9753 + shape, key: 9749 + shape }));

const TOMATO = { held: 30, flies: 29, splats: 31 };
const FLIGHT = { startHeight: 40, endHeight: 24, delay: 28, slope: 15, length: 18, offset: 32, step: 5 };
const FIRST_THROW = 2;
const THROWS_EVERY = 13;
const IN_SIGHT = 10;

interface Lock {
    locks: number;
    opened: number;
    /** Which of the three keys fits. */
    fits: number;
    /** The tick from which they may try again. */
    from: number;
    isFree: boolean;
}
const cells = new WeakMap<Stay, Lock>();
const lockOf = (player: Player): Lock | undefined => {
    const stay = stayIn(player, KEY);
    return stay && cells.get(stay);
};

/** Three keys of different shapes, and which of them the lock is for. */
export const threeKeys = (): { keys: number[]; fits: number } => {
    const keys = SHAPES.map((_, shape) => ({ shape, order: random() }))
        .sort((a, b) => a.order - b.order)
        .slice(0, KEYS_IN.length)
        .map(({ shape }) => shape);
    return { keys, fits: Math.floor(random() * keys.length) };
};

const showsLock = (player: Player, lock: Lock): void => {
    const { keys, fits } = threeKeys();
    lock.fits = fits;
    const { outgoingPackets: client } = player;
    client.updateClientConfig(OPEN_VARP, lock.opened);
    client.updateWidgetModel1(WINDOW, LOCK_SHAPE, SHAPES[keys[fits]].lock);
    keys.forEach((shape, place) => client.updateWidgetModel1(WINDOW, KEYS_IN[place], SHAPES[shape].key));
    BOLTS.forEach((bolt, place) => {
        client.playWidgetAnimation(WINDOW, bolt, place < lock.opened ? Seq.BOLT_OPEN : Seq.BOLT_SHUT);
        for (const child of [bolt, LOCKS[place]]) {
            client.moveWidgetChild(WINDOW, child, 0, place < lock.locks ? 0 : AWAY);
        }
    });
};

const pelts = (tramp: Npc, player: Player): void => {
    tramp.face(player, false, false);
    tramp.say('Take that you thief!');
    tramp.playAnimation(Seq.THROWS);
    tramp.playGraphics({ id: TOMATO.held, height: 96, delay: 0 });
    const lands = fireProjectile(tramp, player, TOMATO.flies, flightDistance(tramp, player), FLIGHT);
    const { instance, position } = player;
    activeWorld.playLocationSound(position, instance.instanceId, 'rs:sound/thrown', 1, 5);
    activeWorld.playLocationSound(position, instance.instanceId, 'rs:sound/apple_splat', 1, 5);
    instance.playGraphic(position.copy(), TOMATO.splats, 96, lands);
};

const { gifts, outOf } = data.pillory;

addRandomEvent(
    roomEvent({
        key: KEY,
        comesOf: ({ work }) => work === 'pickpocketing' || work === 'stalls' || work === 'chests',
        taker: { npc: GUARD, says: player => `${player.displayName}, you're under arrest!` },
        lands: CAGES,
        inTheWorld: true,
        plays: async stay => {
            const { player } = stay;
            const lock: Lock = { locks: LOCKS_AT_FIRST, opened: 0, fits: 0, from: 0, isFree: false };
            cells.set(stay, lock);
            player.playSound('rs:sound/pillory_locked');
            for (let tick = 1; !lock.isFree; tick++) {
                await stay.ticks(1);
                if (tick % THROWS_EVERY === FIRST_THROW) {
                    const tramp = activeWorld.npcList.find(
                        npc =>
                            npc?.exists &&
                            TRAMPS.includes(npc.key) &&
                            npc.instance === player.instance &&
                            npc.position.distanceBetween(player.position) <= IN_SIGHT,
                    );
                    if (tramp) {
                        pelts(tramp, player);
                    }
                }
            }
            player.sendMessage("You've escaped!");
            player.interfaceState.closeAllSlots();
            player.playSound('rs:sound/locked');
            await stay.ticks(1);
            return things(giftFor(randomBetween(0, outOf - 1), gifts));
        },
    }),
);

const unlocks: objectInteractionActionHandler = ({ player }) => {
    const lock = lockOf(player);
    if (!lock) {
        player.sendMessage("You can't unlock the pillory, you'll let all the criminals out!");
        return;
    }
    if (activeWorld.currentTick < lock.from) {
        player.sendMessage('You need to wait a while before you try again.');
        return;
    }
    player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
    showsLock(player, lock);
};

const triesKey = ({ player, buttonId }: ButtonAction): void => {
    const lock = lockOf(player);
    if (!lock || lock.isFree || !player.interfaceState.widgetOpen('screen', WINDOW)) {
        return;
    }
    if (BUTTONS.indexOf(buttonId) !== lock.fits) {
        player.playSound('rs:sound/pillory_wrong');
        lock.locks = Math.min(MOST_LOCKS, lock.locks + 1);
        lock.opened = 0;
        lock.from = activeWorld.currentTick + WAIT_TICKS;
        player.interfaceState.closeAllSlots();
        return;
    }
    lock.opened++;
    player.playSound('rs:sound/pillory_unlock');
    if (lock.opened === lock.locks) {
        lock.isFree = true;
        player.playSound('rs:sound/pillory_success');
        player.outgoingPackets.updateClientConfig(OPEN_VARP, lock.opened);
        return;
    }
    player.sendMessage(`You solved a lock! That's ${lock.opened} down and ${lock.locks - lock.opened} to go!`);
    showsLock(player, lock);
};

export default {
    pluginId: 'rs:random_event_pillory',
    hooks: [
        { type: 'object_interaction', objectIds: 'rs:object/6836', options: 'unlock', walkTo: true, handler: unlocks },
        { type: 'button', widgetId: WINDOW, buttonIds: BUTTONS, handler: triesKey },
    ],
} satisfies ContentPlugin;
