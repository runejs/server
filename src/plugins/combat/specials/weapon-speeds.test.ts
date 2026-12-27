import { resolve } from 'path';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';

/**
 * How many ticks each kind of weapon takes, as Jagex's own manual of 2 November 2006 shows it (article 2010, "Weapon Types": a bar
 * beside each weapon, whose picture is named for the number). The manual has the Tzhaar's mace and maul the wrong way round, 7 and 5.
 * Of the crossbows it shows the plain one, the Phoenix one and Karil's: those of metal are held to the plain one's 6 (CB-109).
 *
 * Spears took six until 9 May 2005 and take four since 21 April 2021, as maces do since that day (the OSRS wiki, each one's changes).
 */
const TICKS: [string, number, RegExp][] = [
    ['daggers', 4, /dagger/],
    ['short swords', 4, /^rs:(?:bronze|iron|steel|black|white|mithril|adamant|rune)_(?:short)?sword$/],
    // Recorded (OSRS 3275), and not the manual's
    ['the training sword', 4, /^rs:training_sword$/],
    ['scimitars', 4, /scimitar/],
    ['claws', 4, /claws/],
    ['the whip', 4, /abyssal_whip/],
    ["the Tzhaar's sword, knife and ring", 4, /toktz_xil_(?:ak|ek|ul)/],
    ["the Slayer's, the gods' and the ancient staff", 4, /^rs:(?:slayer|saradomin|guthix|zamorak|ancient)_staff$/],
    ['shortbows', 4, /shortbow/],
    ["Karil's crossbow", 4, /karils_crossbow/],
    ['maces', 5, /mace/],
    ['longswords', 5, /longsword/],
    ['hatchets', 5, /^rs:(?:bronze|iron|steel|black|mithril|adamant|rune|dragon)_(?:axe|hatchet)$/],
    ['pickaxes', 5, /pickaxe/],
    ['spears', 5, /spear/],
    ["the Tzhaar's mace", 5, /tzhaar_ket_em/],
    ["Guthan's, Torag's and Verac's", 5, /guthans_warspear|torags_hammers|veracs_flail/],
    ['staffs and battlestaves', 5, /^rs:staff|battlestaff|^rs:mystic_\w+_staff|ibans_staff/],
    ['the Seercull, the composite ogre bow and the crystal bow', 5, /seercull|comp_ogre_bow|crystal_bow/],
    ['thrown axes', 5, /thrownaxe/],
    ['battleaxes', 6, /battleaxe/],
    ['warhammers', 6, /warhammer/],
    ["Ahrim's and the Tzhaar's staff", 6, /ahrims_staff|toktz_mej_tal/],
    ['longbows', 6, /longbow/],
    ['crossbows', 6, /^rs:(?:phoenix_|bronze_|blurite_|iron_|steel_|mithril_|adamant_|rune_)?crossbow$/],
    ['javelins', 6, /javelin|jav_n/],
    ['two-handed swords', 7, /2h_sword/],
    ['halberds', 7, /halberd/],
    ['the granite and the Tzhaar maul', 7, /granite_maul|tzhaar_ket_om/],
    ["Dharok's axe", 7, /dharoks_(?:great)?axe/],
    ['the ogre bow', 8, /^rs:ogre_bow$/],
    ['darts', 3, /_dart/],
    ['throwing knives', 3, /^rs:(?:bronze|iron|steel|black|mithril|adamant|rune)_knife/],
];

// Slower than other spears from its first day to this (the OSRS wiki); the manual does not name it
const SLOWER_SPEAR = 'rs:bone_spear';

describe('the attack speed of 2006', () => {
    let items: ItemDetails[];

    beforeAll(async () => {
        const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
        items = Object.values((await loadItemConfigurations(resolve('data/config/items'), registry)).items);
    });

    it.each(TICKS)('of %s is %i ticks', (_name, ticks, kind) => {
        const speeds = items.flatMap(({ key, equipmentData }) => {
            const speed = equipmentData?.offensiveBonuses?.speed;
            return kind.test(key) && key !== SLOWER_SPEAR && speed ? [{ key, speed }] : [];
        });
        expect(speeds.length).toBeGreaterThan(0);
        expect(speeds.filter(({ speed }) => speed !== ticks)).toEqual([]);
    });
});

/** Jagex's manual, 8 November 2006 (article 2822). Harlan hands one to every newcomer who asks. */
it("the training sword is worth a bronze longsword, but for the longsword's speed", async () => {
    const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
    const { items } = await loadItemConfigurations(resolve('data/config/items'), registry);
    const worth = (key: string) => {
        const { offensiveBonuses, defensiveBonuses, skillBonuses } = items[key].equipmentData!;
        return { offensive: { ...offensiveBonuses, speed: undefined }, defensive: defensiveBonuses, skill: skillBonuses };
    };
    expect(worth('rs:training_sword')).toEqual(worth('rs:bronze_longsword'));
});
