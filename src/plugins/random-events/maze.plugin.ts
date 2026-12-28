import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { acrossEdgeOf, isAcrossEdge } from '@plugins/objects/doors/pass-through';
import { stepThrough } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import * as data from '../../../data/config/random-events.json';
import { addRandomEvent } from './core/events';
import { oneOf } from './core/rewards';
import { type Stay, awaited, roomEvent, stayIn, things } from './core/rooms';

/**
 * The maze to which the Mysterious Old Man takes a player: the sooner they touch the shrine in the middle of it, the more they have.
 *
 * It is a spiral of walls, forty-nine of which are doors. There are "4 paths through the map, but access to only one of them depending
 * on where in the map you appear", each with three chests, and they "lead to one-way doors that get you to the center reward"; "the maze
 * reward ends after 4 minutes" (RuneHQ, 28 May 2006). The doors, the four corners the paths begin in and the four one-way doors are the
 * cache's; a walk through it from one of the corners is recorded in OSRS (1764), with the sound of a door, what a one-way door says, the
 * window from when the old man has spoken, and the seven ticks from the shrine back. What he says there is on film (A0V4NJn11ow,
 * 30 June 2007).
 *
 * The rewards are RuneHQ's list without its "various fish", which it does not name. OSRS's have the same three rolls and the
 * same worth whichever thing it is: each thing's divisor there is its value (runes for fights, a tenth of it), and the recording's
 * three come to one number that way. The silver ore and the bronze arrows, which OSRS no longer has, are by the same rule.
 *
 * That a hundredth part goes every five ticks, and none while a box is open, and that each of the three rewards is worth the same and as
 * much as here, is measured on films of April to November 2007 (2gpzn9oNdy0, A0V4NJn11ow, pKHsMpdT0oY, yCBpihIGy68): five minutes in
 * all, where RuneHQ has four.
 *
 * What a chest says of what is in it is on film, 24 May 2007 (yCBpihIGy68): the bronze arrows (0:59), a defence potion (1:07) and the bolts, which
 * "The chest has sent ... to your bank account." (0:25). The other words and "Awww, it's empty!" are Lost City 289's, by that film and two more.
 *
 * UNVERIFIED (MR-62): what is in the chests and the hundredth part each costs, all OSRS's; that a thing goes to the bank when there is no room for
 * it, and when there is none in the bank either, to the ground; and which walls say
 * "I can't open that!", as some do on film: here the plain ones, for the one-way doors are recorded with the other line.
 */
const KEY = 'maze';
const OLD_MAN = 'rs:mysterious_old_man';
const WINDOW = 209;
/** What is left of the reward, which the window shows. */
const LEFT_VARP = 531;
const WANTED = "You need to reach the maze centre, then you'll be returned to where you were.";
const WRONG_WAY = "I don't think that's the right way.";
const NO_DOOR = "I can't open that!";
const EMPTY = "Awww, it's empty!";

const WALL = 'rs:object/3626';
const DOOR = 'rs:object/3628';
/** Those by which the four paths come together; each lets through to the tile it stands on, or from it. */
const ONE_WAY = { 'rs:object/3629': 'from', 'rs:object/3630': 'to', 'rs:object/3631': 'to', 'rs:object/3632': 'from' } as const;
const DOOR_SOUND = 62;

const CHEERS = 862;
const JINGLE = 'rs:jingle_117';
const BACK_TICKS = 7;

const OPEN_CHEST = { object: 3636, animation: 536, sound: 'rs:sound/chest_open', ticks: 100 };

const { ticksPerPercent, rolls, rewards, chest } = data.maze;

/** How much of a thing one roll gives. */
export const amountOf = (worth: number, totalLevel: number, percent: number): number =>
    Math.floor((totalLevel * percent * 10) / (100 * 3 * worth));

const rewardsFor = (player: Player, percent: number): Item[] => {
    const totalLevel = player.skills.values.reduce((sum, { exp }) => sum + player.skills.getLevelForExp(exp), 0);
    return Array.from({ length: rolls }, () => oneOf(rewards))
        .map(({ item, worth, noted }) => ({
            itemId: gameId(noted ? `${item}:noted` : item),
            amount: amountOf(worth, totalLevel, percent),
        }))
        .filter(({ amount }) => amount > 0);
};

/** What is left of the reward of each player there, in percent. */
const left = new WeakMap<Stay, number>();

const leave = (stay: Stay, percent: number): void => {
    left.set(stay, percent);
    stay.player.outgoingPackets.updateClientConfig(LEFT_VARP, percent);
};

const runsDown = async (stay: Stay): Promise<void> => {
    for (let ticks = 0; ; ) {
        await stay.ticks(1);
        const percent = left.get(stay) ?? 0;
        if (percent === 0) {
            return;
        }
        if (!stay.player.interfaceState.hasAnyOpen() && ++ticks % ticksPerPercent === 0) {
            leave(stay, percent - 1);
        }
    }
};

const touched = awaited<void>();

/** The corners the four paths begin in. */
export const CORNERS = [new Position(2891, 4597, 0), new Position(2933, 4597, 0), new Position(2933, 4555, 0), new Position(2891, 4555, 0)];

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: OLD_MAN, says: player => `Aha, you'll do ${player.displayName}!` },
        lands: CORNERS,
        bounds: { x: 2885, y: 4549, w: 55, h: 55, level: 0 },
        // OSRS, rsprox 1764 ticks 9011 and 9145
        beginsAfter: 0,
        backInSilence: true,
        givesAtOnce: true,
        plays: async stay => {
            const { player } = stay;
            const { interfaceState } = player;
            player.sendMessage(WANTED);
            await stay.until(dialogue([player, { npc: OLD_MAN, key: 'man' }], [man => [Mood.neutral, WANTED]]));
            leave(stay, 100);
            interfaceState.openScreenOverlayWidget(WINDOW);
            try {
                // It ends with the stay
                runsDown(stay).catch(() => undefined);
                await touched.next(stay);
            } finally {
                interfaceState.closeScreenOverlayWidget(WINDOW);
            }
            const percent = left.get(stay) ?? 0;
            left.delete(stay);
            player.playAnimation(CHEERS);
            player.music.jingle(JINGLE);
            await stay.ticks(BACK_TICKS);
            return things(...rewardsFor(player, percent));
        },
    }),
);

/** Whether a door lets one through who stands on its own tile, or across it. */
export const letsThrough = (door: string, fromAcross: boolean): boolean => {
    const way = (ONE_WAY as Record<string, 'from' | 'to' | undefined>)[door];
    return way === undefined || (way === 'to') === fromAcross;
};

const goThrough =
    (key: string): objectInteractionActionHandler =>
    ({ player, object, position }) => {
        const fromAcross = isAcrossEdge(object, position, player);
        if (!letsThrough(key, fromAcross)) {
            void dialogue([player], [text => WRONG_WAY]);
            return;
        }
        player.playSound(DOOR_SOUND);
        stepThrough(player, fromAcross ? position.copy() : acrossEdgeOf(object, position));
    };

const opensChest = ({ player, object }: { player: Player; object: LandscapeObject }): void => {
    const { item: found, amount, called } = oneOf(chest);
    player.playAnimation(OPEN_CHEST.animation);
    player.playSound(OPEN_CHEST.sound);
    void player.instance.replaceGameObject(OPEN_CHEST.object, object, OPEN_CHEST.ticks);
    const thing = { itemId: gameId(found), amount };
    const isBanked = !player.inventory.canFit(thing) && player.bank.addStacking(thing) !== null;
    if (!isBanked) {
        giveOrDrop(player, thing);
    }
    const stay = stayIn(player, KEY);
    const percent = stay && left.get(stay);
    if (percent) {
        leave(stay, percent - 1);
    }
    const words = `You've found ${called}!`;
    void dialogue(
        [player],
        [item => [found, isBanked ? `${words}\nThe chest has sent ${amount > 1 ? 'them' : 'it'} to your bank account.` : words]],
    );
};

export default {
    pluginId: 'rs:random_event_maze',
    hooks: [
        ...[DOOR, ...Object.keys(ONE_WAY)].map(door => ({
            type: 'object_interaction' as const,
            objectIds: door as `rs:object/${number}`,
            options: 'open',
            walkTo: true,
            handler: goThrough(door),
        })),
        {
            type: 'object_interaction',
            objectIds: WALL,
            options: 'open',
            walkTo: true,
            handler: ({ player }) => void dialogue([player], [text => NO_DOOR]),
        },
        { type: 'object_interaction', objectIds: 'rs:object/3635', options: 'open', walkTo: true, handler: opensChest },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/3636',
            options: 'search',
            walkTo: true,
            handler: ({ player }) => void dialogue([player], [text => EMPTY]),
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/3634',
            options: 'touch',
            walkTo: true,
            handler: ({ player }) => touched.does(player, KEY, undefined),
        },
    ],
} satisfies ContentPlugin;
