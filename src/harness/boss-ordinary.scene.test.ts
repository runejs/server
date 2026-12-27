import { findItem, newPlayerKit } from '@engine/config/config-handler';
import { type EquipmentSlot, getEquipmentSlot } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import type { BossFight, BossOutcome } from '@plugins/bosses/boss-fight';
import { startBossFight } from '@plugins/bosses/boss-fight';
import potions from '../../data/config/potions.json';
import { Scene } from './scene';

/**
 * The Grail's two bosses against a player as the new-player kit makes them: the kit's levels (acts 1 and 3 have no
 * fights, so nothing is gained on the way) and the kit's gear and food, topped up from the kit's own bank at Seers'.
 * The player fights in melee, eats at 13 hitpoints or below and never steps out of a slam or a falling ceiling, so
 * these are the fights a player who has not learnt them yet sees.
 *
 * Measured on 2026-12-14 with the boss files as they stand, ten seeds a line:
 * - the kit as it logs in (iron scimitar, leather, 4 lobsters) loses both: it is too thin for either fight;
 * - from the bank, the mithril armour and scimitar, the amulet of strength and 20 swordfish beat the False Knight
 *   every time on 4 to 8 of 24 pieces of food, and Sir Mordred 8 times in 10, both deaths in the slowest fights;
 * - the same with the bank's attack and strength potions, drunk as they wear off, beats Mordred every time on 11 to
 *   20 of the food (on 2026-12-15, with cast homes applied as NPCs spawn, the same ten seeds took 6 to 21, median 14);
 * - the bank's rune thrownaxes, at the kit's Ranged 43, beat Mordred on 4 pieces of food: his Ranged defence is 0.
 *
 * Measured again on 2026-12-18, fifty fresh seeds a line, the kit with attack and strength potions against Mordred:
 * - 20 swordfish (24 food) won 47 in 50 (94%), with a median of 7 food left: the margin had thinned since 12-15;
 * - 22 swordfish won 48 in 50 (96%), median 10 left; 20 and the bank's defence potion 48 in 50 (96%), median 11;
 * - 21 swordfish and the defence potion, which fills the pack (28 slots, 25 food), won 49 in 50 (98%), with a
 *   median of 9 food left (7 to 25 eaten). That is the kit now: its bank holds 21 swordfish, and a player who takes
 *   all three of its potions wins Mordred about 49 times in 50. Fifty seeds cannot tell 96% from 98% apart.
 *
 * Measured on 2026-12-19, seeds 550 to 599, the same kit: main as it stood won 48 in 50 (median 16 food eaten); with
 * an actor's queue landing before it acts and the flinch rule of npc_retal_ready (fix/movement-tricks) 45 in 50
 * (median 15). Fifty seeds cannot tell those apart either; the medians say the fight is as hard as it was.
 *
 * Measured on 2026-12-22, seeds 550 to 599, the same kit, after the old hand-placed NPCs left the world (their wander no
 * longer draws on the rolls): 48 in 50, median 15. As hard as it was.
 *
 * Measured on 2026-12-27, seeds 550 to 599, the same kit, pack 37: 46 in 50, median 15.5. As hard as it was, as far as fifty can tell.
 *
 * Measured on 2026-12-28, seeds 1000 to 1024 and 2000 to 2024, the same kit, pack 39 (people stroll at any distance they are seen from):
 * 50 in 50, median 14.5, twice the last piece eaten. As hard as it was, as far as fifty can tell.
 * The tests hold the two lines the Grail is tuned for.
 */
const START = { x: 2758, y: 3494 };
const INVENTORY_TAB = 3;
const EAT_AT = 13;
const CONSUME_TICKS = 3;
const MAX_TICKS = 900;
const SEEDS = [401, 402, 403, 404, 405];
const FOODS = ['rs:lobster', 'rs:swordfish'];
const ARMOUR_FROM_BANK = [
    'rs:mithril_full_helm',
    'rs:mithril_platebody',
    'rs:mithril_platelegs',
    'rs:mithril_kiteshield',
    'rs:mithril_scimitar',
    'rs:amulet_of_strength',
];
const SWORDFISH_FROM_BANK = 21;
// Drunk again once the boost has all but worn off
const POTIONS = [
    { doses: potions['rs:attack_potion'].doses, skill: 'attack' as const },
    { doses: potions['rs:strength_potion'].doses, skill: 'strength' as const },
    { doses: potions['rs:defence_potion'].doses, skill: 'defence' as const },
];
// Mordred is the harder fight, and is lost some four times in a hundred. Which seed lands where moves whenever anything in the world draws a
// random number in a different order (an NPC walking from a different tile, say), so no seed is pinned to win: of six, one may be lost or
// won with the last bite, which more than one is in some two runs of a hundred. That it is as hard as measured above, their median says.
const MORDRED_SEEDS = [2000, 2001, 2002, 2003, 2004, 2005];
const MORDRED_LOST_AT_MOST = 1;
const MORDRED_MEDIAN_EATEN = 10;

interface Loadout {
    equipment: Partial<Record<EquipmentSlot, Item>>;
    inventory: Item[];
}

const idOf = (key: string): number => findItem(key)!.gameId;

/**
 * Takes something out of the kit's bank, so the test fails if the kit stops holding it.
 */
const banked = (item: string | number, amount = 1): Item => {
    const itemId = typeof item === 'number' ? item : idOf(item);
    const held = newPlayerKit.bank.find(entry => entry.itemId === itemId);
    if (!held || held.amount < amount) {
        throw new Error(`The kit's bank has no ${amount} × ${item}`);
    }
    return { itemId, amount };
};

/**
 * The kit as it logs in, its food, and from the bank the armour, the scimitar and the swordfish.
 */
const fromTheBank = (withPotions: boolean): Loadout => {
    const equipment: Loadout['equipment'] = Object.fromEntries(
        newPlayerKit.equipment.map(item => [getEquipmentSlot(item.index), { itemId: item.itemId, amount: item.amount }]),
    );
    for (const key of ARMOUR_FROM_BANK) {
        equipment[findItem(key)!.equipmentData!.equipmentSlot] = banked(key);
    }
    const inventory = newPlayerKit.inventory.filter(item => FOODS.some(key => idOf(key) === item.itemId));
    for (let i = 0; i < SWORDFISH_FROM_BANK; i++) {
        inventory.push(banked('rs:swordfish'));
    }
    if (withPotions) {
        inventory.push(...POTIONS.map(({ doses }) => banked(doses[0])));
    }
    return { equipment, inventory };
};

const foodHeldBy = (player: Player): number[] =>
    player.inventory.items.flatMap((item, slot) => (item && FOODS.some(key => idOf(key) === item.itemId) ? [slot] : []));

/**
 * Fights the boss with the loadout as the player described above would, to the end.
 */
const fight = async (
    boss: string,
    seed: number,
    loadoutOf: () => Loadout,
): Promise<{ outcome?: BossOutcome; eaten: number; food: number }> => {
    const scene = await Scene.create({ seed });
    try {
        // The kit and the items are known once the scene's world has loaded its config
        const loadout = loadoutOf();
        scene.placePlayer({ at: START, skills: newPlayerKit.skills, equipment: loadout.equipment, inventory: loadout.inventory });
        const { player, time } = await scene.begin();
        const owner = scene.world.findPlayer(scene.username)!;
        await player.openTab(INVENTORY_TAB);
        const starting = startBossFight(owner, boss);
        await time.advance(12);
        const started: BossFight = await starting;
        let outcome: BossOutcome | undefined;
        started.outcome.then(result => (outcome = result));
        const food = foodHeldBy(owner).length;
        let eaten = 0;
        let consumedAt = -Infinity;
        for (let tick = 0; tick < MAX_TICKS && outcome === undefined; tick++) {
            await time.advance(1);
            const hitpoints = owner.skills.hitpoints.level;
            if (hitpoints <= 0 || tick - consumedAt < CONSUME_TICKS) {
                continue;
            }
            const [slot] = foodHeldBy(owner);
            if (hitpoints <= EAT_AT && slot !== undefined) {
                await player.click(`item:${slot}`, 'Eat');
                eaten++;
                consumedAt = tick;
                continue;
            }
            for (const { doses, skill } of POTIONS) {
                const potion = owner.inventory.items.findIndex(item => item && doses.includes(item.itemId));
                if (potion >= 0 && owner.skills[skill].level <= owner.skills[skill].levelForExp + 1) {
                    await player.click(`item:${potion}`, 'Drink');
                    consumedAt = tick;
                    break;
                }
            }
        }
        return { outcome, eaten, food };
    } finally {
        await scene.destroy();
    }
};

describe.each(SEEDS)('the False Knight against the kit with armour and food from the bank, seed %i', seed => {
    let result: Awaited<ReturnType<typeof fight>>;

    beforeAll(async () => {
        result = await fight('boss:false_knight', seed, () => fromTheBank(false));
    }, 600_000);

    it('is won, with food left over', () => {
        expect(result.outcome).toBe('won');
        expect(result.eaten).toBeLessThan(result.food);
    });
});

describe('Sir Mordred against the kit with armour, food and potions from the bank', () => {
    const results: { seed: number; outcome?: BossOutcome; eaten: number; food: number }[] = [];

    beforeAll(async () => {
        for (const seed of MORDRED_SEEDS) {
            results.push({ seed, ...(await fight('boss:sir_mordred', seed, () => fromTheBank(true))) });
        }
    }, 1_800_000);

    it('is won nearly every time, with food left over', () => {
        const lost = results.filter(result => result.outcome !== 'won' || result.eaten >= result.food);
        if (lost.length > MORDRED_LOST_AT_MOST) {
            throw new Error(`Lost, or won with the last bite, ${lost.length} of ${results.length}: ${JSON.stringify(lost)}`);
        }
    });

    it('takes a good part of the food in a typical fight', () => {
        // The median of an even number of seeds: the mean of the middle two
        const eaten = results.map(result => result.eaten).sort((a, b) => a - b);
        const median = (eaten[eaten.length / 2 - 1] + eaten[eaten.length / 2]) / 2;
        expect(median).toBeGreaterThanOrEqual(MORDRED_MEDIAN_EATEN);
    });
});
