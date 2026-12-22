import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { rollBetween, streamOf } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';

/**
 * The dwarven miners who stock Ordan's ore store at the Blast Furnace: one after another they bring him 20 to 39 of one
 * ore, up to 100 of each, and leave with an empty sack. The clock, the places, the words and the amounts are recorded in
 * OSRS (captures 1757 and 3278, some fifty visits alike); that he holds 100 and is brought ores is tip.it's of 4 September
 * 2005 too.
 *
 * UNVERIFIED (MF-66): that the clock was the same in 2006. A video of the Blast Furnace of 2005-06 would settle it.
 */
const ORDAN = 'rs:ordan';
const SHOP = 'rs:shop/smithing_guild_ore_seller';
const FULL = 100;

/** Ticks into a visit: in at the door, the sack handed over, Ordan's answer, out of the door; and until the next. */
const SPEAKS = 14;
const ANSWERED = 17;
const GONE = 31;
const EVERY = 34;

const DOOR = new Position(1939, 4959, 0);
const COUNTER = new Position(1936, 4965, 0);

/** The three miners who take turns, with a full sack and with an empty one. */
const MINERS = [
    { full: 'rs:dwarven_miner:2550', empty: 'rs:dwarven_miner:2210' },
    { full: 'rs:dwarven_miner:2551', empty: 'rs:dwarven_miner:2214' },
    { full: 'rs:dwarven_miner:2552', empty: 'rs:dwarven_miner:2218' },
];

const ORES: { item: string; words: (amount: number) => string }[] = [
    ...['copper', 'tin', 'iron', 'mithril', 'silver', 'gold'].map(ore => ({
        item: `rs:${ore}_ore`,
        words: (amount: number) => `${amount} ores of ${ore}`,
    })),
    { item: 'rs:coal', words: amount => `${amount} pieces of coal` },
];

const walk = (miner: Npc, to: Position): void => {
    miner.pathfinding.walkTo(to, { pathingSearchRadius: 16 });
};

/** Puts the ore in the shop as far as there is room, and says whether any went in. */
const stockUp = (item: string, amount: number): boolean => {
    const { container } = findShop(SHOP)!;
    const slot = container.findIndex(gameId(item));
    const held = container.amount(gameId(item));
    if (held >= FULL) {
        return false;
    }
    container.set(slot, { itemId: gameId(item), amount: Math.min(FULL, held + amount) });
    return true;
};

const deliveries = new WeakSet<World>();

/** One miner after another, for as long as the world runs and Ordan is there. */
const startDeliveries = (world: World): void => {
    if (deliveries.has(world)) {
        return;
    }
    deliveries.add(world);
    // Its own stream, as this runs whoever is about
    const roll = streamOf('ordans_ores');
    let clock = 0;
    let turn = 0;
    let visit: { miner: Npc; looks: (typeof MINERS)[number]; ore: (typeof ORES)[number]; amount: number } | null = null;

    world.tickComplete.subscribe(() => {
        const tick = clock % EVERY;
        const [ordan] = world.findNpcsByKey(ORDAN);
        if (tick === 0) {
            if (!ordan) {
                return;
            }
            const looks = MINERS[turn++ % MINERS.length];
            const ore = ORES[rollBetween(roll, 0, ORES.length - 1)];
            const amount = rollBetween(roll, 20, 39);
            void world.spawnNpc(looks.full, DOOR, 'NORTH', 0, null, { respawn: false }).then(miner => {
                visit = { miner, looks, ore, amount };
                walk(miner, COUNTER);
            });
        } else if (visit && tick === SPEAKS) {
            visit.miner.say(`Here, ${visit.ore.words(visit.amount)}.`);
        } else if (visit && tick === ANSWERED) {
            const taken = stockUp(visit.ore.item, visit.amount);
            ordan?.say(taken ? 'Thanks.' : "Thanks, I'll send them to storage.");
            visit.miner.transformInto(visit.looks.empty);
            walk(visit.miner, DOOR);
        } else if (visit && tick === GONE) {
            visit.miner.despawn();
            visit = null;
        }
        clock++;
    });
};

export default {
    pluginId: 'rs:ordan_ore_deliveries',
    hooks: [{ type: 'player_init', handler: () => startDeliveries(activeWorld) }],
} as ContentPlugin;
