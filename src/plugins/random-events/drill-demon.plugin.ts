import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { tells } from './core/manners';
import { FOR_ONE_WHO_HAS_ALL, oneOf, owns, single } from './core/rewards';
import { type Stay, roomEvent, stayIn, things } from './core/rooms';

/**
 * Sergeant Damien, the drill demon: four mats, a sign behind each with the exercise that is done on it, and an order. The signs change
 * places with every order. He gives a piece of his uniform.
 *
 * The words, the exercises and their ticks are recorded in OSRS (1134 and 1846), whose five right ones they are too. The set is three
 * pieces, "which can no longer be traded" (tip.it, 31 October 2006).
 *
 * That five right ones are enough, and his words but the order for push ups, are on two films of 21 and 24 May 2007 (ljih_LsIyFM,
 * 2nxgYXs7cCw). The sign's picture, which stands in the box after each order there, is an item of a later cache than ours.
 *
 * UNVERIFIED (MR-52): the order for push ups and the word for a wrong exercise, by the others; what he says as he comes, which is tip.it's
 * ("Drop and give me 100 pushups, Private!"); and what he gives to one who has the set, the mime's 500 coins, where the RuneScape wiki of
 * 2007 has coins or gems.
 */
const KEY = 'drill demon';
const DAMIEN = 'rs:sergeant_damien';
const RIGHT_ONES = 5;
const UNIFORM = ['rs:camo_helmet', 'rs:camo_top', 'rs:camo_bottoms'];

/** By the number a sign's varbit takes for it: what its picture shows. */
const EXERCISES = [
    { animation: 2764, ticks: 5, order: 'Get yourself over there and jog on that mat private!', prompt: 'jog on the spot' },
    { animation: 2763, ticks: 7, order: 'Get on that mat and give me sit ups private!', prompt: 'do some sit ups' },
    { animation: 2762, ticks: 6, order: 'Drop and give me push ups on that mat private!', prompt: 'do some push ups' },
    { animation: 2761, ticks: 8, order: 'I want to see you on that mat doing star jumps private!', prompt: 'do some starjumps' },
];
/** The mats west to east, each two tiles long, and the varbit of the sign behind each. */
const MATS = [
    { object: 'rs:object/10076', x: 3160, sign: 1335 },
    { object: 'rs:object/10077', x: 3162, sign: 1336 },
    { object: 'rs:object/10078', x: 3164, sign: 1337 },
    { object: 'rs:object/10079', x: 3166, sign: 1338 },
];
const ON_THE_MAT = 4820;
/** Ticks from standing on the mat to the exercise: at once for one who is there already. */
const GETS_READY_TICKS = 3;

const shuffled = <T>(things: readonly T[]): T[] =>
    things
        .map(thing => ({ thing, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ thing }) => thing);

interface Order {
    /** The exercise each mat's sign shows. */
    signs: number[];
    wanted: number;
    /** The player is on a mat, and at it. */
    begins: (mat: number) => void;
    /** He has said it, and it may be done. */
    given: boolean;
}
const orders = new WeakMap<Stay, Order>();

const says = (stay: Stay, words: string): Promise<void> => stay.until(tells(stay.player, stay.host, Mood.angry, words));

const showSigns = (player: Player, signs: number[]): void => MATS.forEach(({ sign }, mat) => setVarbit(player, sign, signs[mat]));

/** A drill, from his order to the end of the exercise. Whether it was the right one. */
const drills = async (stay: Stay, opening: string): Promise<boolean> => {
    const { player } = stay;
    const wanted = Math.floor(random() * EXERCISES.length);
    const signs = shuffled(EXERCISES.map((_, exercise) => exercise));
    showSigns(player, signs);
    let order: Order | undefined;
    const chosen = new Promise<number>(resolve => {
        order = { signs, wanted, given: false, begins: resolve };
    });
    orders.set(stay, order!);
    await says(stay, `${opening}${EXERCISES[wanted].order}`);
    order!.given = true;
    // It stays up until they go, and going closes it: nothing waits for it
    void dialogue([player], [text => `Go to this mat and ${EXERCISES[wanted].prompt}!`]);

    const exercise = signs[await stay.until(chosen)];
    const { animation, ticks } = EXERCISES[exercise];
    player.playAnimation(animation);
    await stay.ticks(ticks);
    player.stopAnimation();
    return exercise === wanted;
};

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: DAMIEN, says: () => 'Drop and give me 100 pushups, Private!' },
        lands: new Position(3163, 4820, 0),
        bounds: { x: 3159, y: 4817, w: 10, h: 5, level: 0 },
        cast: [{ npc: DAMIEN, at: new Position(3163, 4818, 0), face: 'NORTH' }],
        // Every tab is there on the film of 21 May 2007 (ljih_LsIyFM). OSRS shuts them (rsprox 1134)
        shuts: [],
        // OSRS, rsprox 1134 tick 16131, 1846 tick 2103 and 1852 tick 5112
        backInSilence: true,
        givesAtOnce: true,
        plays: async stay => {
            const { player } = stay;
            await says(stay, 'Move yourself private! Follow my orders and you may, just may, leave here in a fit state for my corps!');
            let opening = '';
            for (let right = 0; right < RIGHT_ONES; ) {
                if (await drills(stay, opening)) {
                    right++;
                    opening = '';
                } else {
                    opening = 'Wrong exercise, worm! ';
                }
            }
            await says(stay, "Well I'll be, you actually did it private. Now take this and get yourself out of my sight.");
            showSigns(player, [0, 0, 0, 0]);
            const missing = UNIFORM.filter(piece => !owns(player, piece));
            return things(missing.length > 0 ? single(oneOf(missing)) : FOR_ONE_WHO_HAS_ALL);
        },
    }),
);

const useMat: objectInteractionActionHandler = async ({ player, object }) => {
    const stay = stayIn(player, KEY);
    const order = stay && orders.get(stay);
    if (!stay || !order) {
        return;
    }
    if (!order.given) {
        await says(stay, "I haven't given you the order yet, worm!").catch(() => undefined);
        return;
    }
    // One at a time, and the first that is begun counts
    orders.delete(stay);
    const mat = MATS.findIndex(({ x }) => x === object.x);
    const spot = new Position(object.x, ON_THE_MAT, 0);
    try {
        const there = player.position.equals(spot);
        if (!there) {
            player.walkingQueue.stepOnto(spot);
        }
        await player.delayManager.applyDelay(there ? 1 : GETS_READY_TICKS + 1);
        // Held for as long as the exercise takes: they are at it
        player.delayManager.applyDelay(EXERCISES[order.signs[mat]].ticks).catch(() => undefined);
    } catch {
        return;
    }
    order.begins(mat);
};

export default {
    pluginId: 'rs:random_event_drill_demon',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: MATS.map(({ object }) => object),
            options: 'use',
            walkTo: true,
            handler: useMat,
        },
        {
            type: 'npc_interaction',
            npcs: DAMIEN,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            // Asked again, he says again what he wants
            handler: ({ player, npc }) => {
                const stay = stayIn(player, KEY);
                const order = stay && orders.get(stay);
                return order?.given ? tells(player, npc, Mood.angry, EXERCISES[order.wanted].order) : undefined;
            },
        },
    ],
} satisfies ContentPlugin;
