import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { FOR_ONE_WHO_HAS_ALL, oneOf, owns, single } from './core/rewards';
import { type Stay, awaited, roomEvent, stayIn, things } from './core/rooms';
import { farPlace } from './core/thrown';

/**
 * The Freaky Forester: he has the player kill a pheasant with as many tails as he says, and bring him its meat. For the right one there
 * is a portal out and a piece of his clothes; one who brings another is thrown far away. Every blow at a pheasant is for five, all it
 * has, and teaches nothing (the RuneScape wiki, 1 August 2007).
 *
 * The clearing, its twelve pheasants, the ticks and what he says there are recorded in OSRS (1757). What he says as he comes for the
 * player is on film (HpmsgVshwxg, 23 June 2007, at 4:27: "Ah, ..., just the person I need!", from one in a brown hat, which of all who
 * come is his).
 *
 * What he asks for, his thanks and the box at the end are on a film of 1 February 2007 (X6OcjbMRVdw), where one who logs in there is asked
 * again.
 *
 * UNVERIFIED (MR-64): what he says besides, which is OSRS's; that he says nothing to one with the wrong meat; what the box calls the hat and
 * the top; what one with the whole outfit gets (the mime's 500 coins; the RuneScape wiki of 2007 has coins or gems); and that a pheasant is
 * back at once.
 */
const KEY = 'forester';
const FORESTER = 'rs:freaky_forester';
const PORTAL = 'rs:object/8972';
/** Each piece, and what it is in the box that goes with it. */
const LEDERHOSEN: Record<string, string> = { hat: 'a lederhosen hat', top: 'a lederhosen top', shorts: 'lederhosen legs' };
/** The meat of the bird he asked for, and of another. */
const RIGHT = 'rs:raw_pheasant';
const WRONG = 'rs:raw_pheasant:6179';

const TAILS: Record<string, number> = { 'rs:pheasant': 1, 'rs:pheasant:2460': 2, 'rs:pheasant:2461': 3, 'rs:pheasant:2462': 4 };
const PHEASANTS = Object.keys(TAILS);
const isPheasant = (actor: Actor): actor is Npc => isNpc(actor) && PHEASANTS.includes(actor.key);
const NUMBERS = ['no', 'one', 'two', 'three', 'four'];
const FEWEST_ASKED = 2;
const HITPOINTS = 5;
const ROAMS = 5;

const FLOCK: [npc: string, x: number, y: number][] = [
    ['rs:pheasant', 2597, 4779],
    ['rs:pheasant', 2598, 4774],
    ['rs:pheasant', 2605, 4777],
    ['rs:pheasant:2460', 2598, 4777],
    ['rs:pheasant:2460', 2606, 4778],
    ['rs:pheasant:2460', 2608, 4772],
    ['rs:pheasant:2461', 2600, 4777],
    ['rs:pheasant:2461', 2603, 4769],
    ['rs:pheasant:2461', 2607, 4775],
    ['rs:pheasant:2462', 2599, 4772],
    ['rs:pheasant:2462', 2603, 4774],
    ['rs:pheasant:2462', 2610, 4774],
];

interface Hunt {
    tails: number;
    asks: string;
    /** One with that many tails is dead. */
    killed: boolean;
    /** He has had its meat. */
    done: boolean;
}
const hunts = new WeakMap<Stay, Hunt>();
const huntOf = (player: Player): Hunt | undefined => {
    const stay = stayIn(player, KEY);
    return stay && hunts.get(stay);
};

const newHunt = (player: Player): Hunt => {
    const tails = FEWEST_ASKED + Math.floor(random() * (PHEASANTS.length - FEWEST_ASKED + 1));
    return {
        tails,
        asks: `Hey there ${player.displayName}. Can you kill the ${NUMBERS[tails]} tailed pheasant please. Bring me the raw pheasant when you're done.`,
        killed: false,
        done: false,
    };
};

const says = (player: Player, mood: (typeof Mood)[keyof typeof Mood], words: string): Promise<boolean> =>
    dialogue([player, { npc: FORESTER, key: 'forester' }], [forester => [mood, words]]);

const leaves = awaited<'done' | 'wrong'>();

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: FORESTER, says: player => `Ah, ${player.displayName}, just the person I need!` },
        lands: new Position(2598, 4774, 0),
        bounds: { x: 2592, y: 4766, w: 21, h: 16, level: 0 },
        cast: [
            { npc: FORESTER, at: new Position(2599, 4775, 0), face: 'SOUTH' },
            ...FLOCK.map(([npc, x, y]) => ({ npc, at: new Position(x, y, 0), face: 'SOUTH' as const, roams: ROAMS })),
        ],
        // A pheasant is hunted with whatever the player has
        shuts: [],
        props: [RIGHT, WRONG],
        // OSRS, rsprox 554 tick 14544, 1757 tick 15061 and 3998 tick 3063
        backInSilence: true,
        plays: async stay => {
            const { player } = stay;
            const hunt = newHunt(player);
            hunts.set(stay, hunt);
            void says(player, Mood.neutral, hunt.asks);
            if ((await leaves.next(stay)) === 'wrong') {
                stay.goesTo(farPlace());
                return () => undefined;
            }
            const missing = Object.keys(LEDERHOSEN).filter(piece => !owns(player, `rs:lederhosen_${piece}`));
            const piece = missing.length > 0 ? oneOf(missing) : undefined;
            return back => {
                things(piece ? single(`rs:lederhosen_${piece}`) : FOR_ONE_WHO_HAS_ALL)(back);
                return () => void says(back, Mood.happy, `You get ${piece ? LEDERHOSEN[piece] : 'some coins'} for your help, many thanks!`);
            };
        },
    }),
);

const BRING = 'Now bring me the raw pheasant.';
const wants = (player: Player, { killed, asks }: Hunt): Promise<boolean> => says(player, Mood.neutral, killed ? BRING : asks);

const take = (player: Player, meat: string): boolean => player.removeFirstItem(gameId(meat)) !== -1;

const talksTo = (player: Player): Promise<boolean> | undefined => {
    const hunt = huntOf(player);
    if (!hunt) {
        return undefined;
    }
    if (hunt.done) {
        const another = [RIGHT, WRONG].some(meat => player.inventory.has(gameId(meat)));
        return says(
            player,
            Mood.neutral,
            another
                ? "I don't need any more of those. You are free to exit the area now."
                : `Okay, ${player.displayName}, you can leave the area now.`,
        );
    }
    if (hunt.killed && take(player, RIGHT)) {
        hunt.done = true;
        return says(player, Mood.happy, `Thanks, ${player.displayName}, you may leave the area now.`);
    }
    if (take(player, WRONG)) {
        leaves.does(player, KEY, 'wrong');
        return undefined;
    }
    return wants(player, hunt);
};

const throughPortal = (player: Player): void => {
    const hunt = huntOf(player);
    if (hunt?.done) {
        leaves.does(player, KEY, 'done');
    } else if (hunt) {
        void wants(player, hunt);
    }
};

const dies: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    const stay = stayIn(killer, KEY);
    const hunt = stay && hunts.get(stay);
    const isRight = !hunt || TAILS[npc.key] === hunt.tails;
    npc.instance.spawnWorldItem(gameId(isRight ? RIGHT : WRONG), npc.position.copy(), { owner: killer, expires: 200 });
    if (!hunt) {
        return;
    }
    if (isRight) {
        hunt.killed = true;
        void wants(killer, hunt);
    }
    stay.ticks(1)
        .then(() => stay.adds(npc.key, npc.initialPosition, 'SOUTH', ROAMS))
        .catch(() => undefined);
};

setAttackRule('freaky-forester', (player, target) => {
    if (!isPheasant(target)) {
        return undefined;
    }
    const hunt = huntOf(player);
    if (hunt?.done) {
        return "You don't need to attack any more pheasants. You're allowed to leave.";
    }
    return hunt?.killed && player.inventory.has(gameId(RIGHT)) ? 'You already have a pheasant carcass.' : undefined;
});

export default {
    pluginId: 'rs:random_event_freaky_forester',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: FORESTER,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: ({ player }) => void talksTo(player),
        },
        { type: 'item_on_npc', npcs: FORESTER, itemIds: [RIGHT, WRONG], walkTo: true, handler: ({ player }) => void talksTo(player) },
        { type: 'object_interaction', objectIds: PORTAL, options: 'enter', walkTo: true, handler: ({ player }) => throughPortal(player) },
        { type: 'npc_death', npcs: PHEASANTS, handler: dies },
        {
            type: 'combat_modifier',
            stages: ['accuracy', 'damage'],
            handler: swing => {
                const { attacker, defender } = swing;
                if (!isPheasant(defender) || !isPlayer(attacker) || !huntOf(attacker)) {
                    return;
                }
                if (swing.stage === 'accuracy') {
                    swing.throughDefence = true;
                } else {
                    swing.multipliers.push(0);
                    swing.bonuses.push(HITPOINTS);
                }
            },
        },
    ],
} satisfies ContentPlugin;
