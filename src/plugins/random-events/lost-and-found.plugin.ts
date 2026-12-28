import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { STANDARD_LOOK, leaveByTeleport } from '@plugins/buttons/magic-teleports.plugin';
import { drainStat } from '@plugins/combat/core/effects';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { detourNextLanding } from '@plugins/items/teleports/crossing';
import { addRandomEvent, eventOver, mayBeVisited } from './core/events';
import { addRoom, awaited, sendTo } from './core/rooms';

/**
 * The Lost and Found office of the Teleportation Matrix: a teleport spell, or the one to or from the essence mine, lands the player
 * among four levers, one of them unlike the others. Pulling that one has them go on to where they were going (Jagex's article,
 * 2 November 2006), with "the runes that you were previously using". RuneHQ's one law and three air runes are those of the spells to
 * Varrock, Lumbridge and Falador, less the rune that tells them apart. Eight to thirteen essence for the mine's is Sal's Realm's and
 * the RuneScape wiki's of June 2007, and so is that a wrong lever takes ten levels of Magic.
 *
 * What a lever looks like is its varbit's to say. The words as it begins are Lost City 377's, from a film of 8 June 2007
 * (BX_WYBKR-MU); the rest are the OSRS wiki's.
 *
 * The words for a wrong lever are on a film of 16 March 2007 (mwUtqgzqgpk, 0:20 and 0:28).
 *
 * UNVERIFIED (MR-61): that a lever is pulled without a gesture or a sound, that the essence is noted, and that all four levers change after
 * a wrong one. The picture of one of those films, or Pc0gLKWblPQ's, would settle them.
 */
const KEY = 'lost and found';
const APPENDAGES = [
    { object: 'rs:object/8994', shape: 874 },
    { object: 'rs:object/8995', shape: 875 },
    { object: 'rs:object/8996', shape: 876 },
    { object: 'rs:object/8997', shape: 877 },
];
const SHAPES = 8;
const WRONG_COSTS = 10;
const ESSENCE = { item: 'rs:rune_essence:noted', least: 8, most: 13 };

const FAULT =
    'There has been a fault in the teleportation matrix. Please operate the odd appendage out to be forwarded to your destination.';
const NO_GOOD = 'You operate the appendage to no good effect.';
const REMINDER = 'The Operators of the Teleportation Matrix remind you to operate the ODD appendage to be forwarded to your destination.';
const SORRY = 'Abyssal Services apologise for any inconvenience.';

/** Four levers' shapes, three alike and one odd. */
export const levers = (): { shapes: number[]; odd: number } => {
    const alike = Math.floor(random() * SHAPES);
    const other = (alike + 1 + Math.floor(random() * (SHAPES - 1))) % SHAPES;
    const odd = Math.floor(random() * APPENDAGES.length);
    return { shapes: APPENDAGES.map((_, place) => (place === odd ? other : alike)), odd };
};

const operated = awaited<number>();

/** What the Matrix owes them, said beside a picture of it. */
const recompense =
    (runes: Item[]) =>
    (player: Player): void => {
        const isEssence = runes.length === 0;
        const owed = isEssence ? [{ itemId: gameId(ESSENCE.item), amount: randomBetween(ESSENCE.least, ESSENCE.most) }] : runes;
        owed.forEach(item => giveOrDrop(player, item));
        const words = `${SORRY} Please accept ${isEssence ? 'this rune essence' : 'these runes'} in way of recompense.`;
        const [first, second] = owed.map(({ itemId }) => findItem(itemId)?.key ?? '');
        void dialogue([player], [second ? items => [first, second, words] : item => [first, words]]);
    };

const office = addRoom({
    key: KEY,
    lands: new Position(2338, 4747, 0),
    bounds: { x: 2338, y: 4747, w: 1, h: 1, level: 0 },
    // Every tab is there on the film of 8 June 2007 (BX_WYBKR-MU). Lost City shuts them
    shuts: [],
    plays: async stay => {
        const { player } = stay;
        player.sendMessage(FAULT);
        void dialogue([player], [text => FAULT]);
        for (;;) {
            const { shapes, odd } = levers();
            APPENDAGES.forEach(({ shape }, place) => setVarbit(player, shape, shapes[place]));
            if ((await operated.next(stay)) === odd) {
                break;
            }
            drainStat(player, 'magic', WRONG_COSTS, 0);
            player.sendMessage(REMINDER);
            void dialogue([player], [text => `${NO_GOOD} ${REMINDER}`]);
            await stay.ticks(1);
        }
        player.interfaceState.closeAllSlots();
        await stay.until(leaveByTeleport(player, STANDARD_LOOK));
        return recompense(stay.owed);
    },
    // They arrive as by the teleport they began with
    backInSilence: true,
    givesAtOnce: true,
});

addRandomEvent({
    key: KEY,
    comesOf: turn => turn.teleport !== undefined,
    leavesTurn: true,
    begin: (player, turn) => {
        const runes = turn?.teleport?.runes;
        if (!runes) {
            return false;
        }
        detourNextLanding(player, landing => {
            if (!mayBeVisited(player)) {
                eventOver(player);
                return false;
            }
            sendTo(player, office, landing, { owed: runes });
            return true;
        });
        return true;
    },
});

export default {
    pluginId: 'rs:random_event_lost_and_found',
    hooks: APPENDAGES.map(({ object }, place) => ({
        type: 'object_interaction' as const,
        objectIds: object,
        options: 'operate',
        walkTo: true,
        handler: ({ player }: { player: Player }) => operated.does(player, KEY, place),
    })),
} satisfies ContentPlugin;
