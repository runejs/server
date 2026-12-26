import { findItem, widgets } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * Combination runes, as OSRS recordings 1858 and 1757 show them and the OSRS wiki (Runecraft, Binding necklace) gives
 * their rules: the other element's talisman or rune used on an altar, with pure essence; one talisman a craft; each
 * rune binds one time in two, every one while a Binding necklace is worn (15 crafts, then it crumbles: it had no sixteenth before 24 March 2016); XP only for
 * runes made; the animation, graphic and sound whether it binds or not; "You bind the temple's power into lava
 * runes.", "You partially succeed to bind the temple's power into mud runes.", "You fail to bind the runes." and
 * "You need a fire talisman to bind lava runes." as recorded. Mist runes need level 6, and steam runes made at the
 * water altar give 9.3 XP each.
 */
const id = (key: string): number => findItem(key)!.gameId;
// Beside each altar, where the recordings stood (1858 at the fire altar, 1757 at the earth and water altars)
const BY_FIRE_ALTAR = new Position(2583, 4839, 0);
const BY_EARTH_ALTAR = new Position(2657, 4839, 0);
const BY_WATER_ALTAR = new Position(2718, 4835, 0);

const ofType = (observations: Observation[], type: string) => observations.filter(o => o.type === type);
const said = (observations: Observation[]) => ofType(observations, 'message.ReceiveChatboxMessage').map(o => String(o.message));

describe('combination runes', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === id(key))
            .reduce((sum, item) => sum + item!.amount, 0);
    const xp = () => self().skills.get(Skill.RUNECRAFTING).exp;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 43 });
        scene.placePlayer({ at: { x: BY_FIRE_ALTAR.x, y: BY_FIRE_ALTAR.y }, skills: { runecrafting: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Fills the inventory afresh: the item used first, in slot 0, then the rest. */
    const carry = (items: { key: string; amount?: number }[]) => {
        self().inventory.clear();
        for (const { key, amount } of items) {
            if (findItem(key)!.stackable) {
                self().inventory.add({ itemId: id(key), amount: amount ?? 1 });
            } else {
                for (let i = 0; i < (amount ?? 1); i++) {
                    self().inventory.add({ itemId: id(key), amount: 1 });
                }
            }
        }
        self().outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, self().inventory);
    };

    const useOnAltar = async (key: string): Promise<Observation[]> => {
        await time.advance(1);
        const altar = (await player.look(15)).entities.find(e => e.type === 'object' && e.name === 'Altar')!;
        const slot = self().inventory.items.findIndex(item => item?.itemId === id(key));
        await player.click(`item:${slot}`, 'Use');
        await player.click(altar.ref);
        const seen: Observation[] = [];
        for (let tick = 0; tick < 6; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return seen;
    };

    it('binds every rune with a Binding necklace worn, for one talisman, from the talisman used on the fire altar', async () => {
        self().equipment.set(2, { itemId: id('rs:binding_necklace'), amount: 1 });
        self().equipmentChanged();
        carry([
            { key: 'rs:earth_talisman', amount: 2 },
            { key: 'rs:earth_rune', amount: 50 },
            { key: 'rs:pure_essence', amount: 5 },
        ]);
        const before = xp();
        const seen = await useOnAltar('rs:earth_talisman');
        expect(count('rs:lava_rune')).toBe(5);
        expect(count('rs:earth_rune')).toBe(45);
        expect(count('rs:pure_essence')).toBe(0);
        expect(count('rs:earth_talisman')).toBe(1);
        expect(xp() - before).toBeCloseTo(52.5, 5);
        expect(said(seen)).toContain("You bind the temple's power into lava runes.");
        expect(ofType(seen, 'self.animation').map(o => o.id)).toContain(791);
        expect(ofType(seen, 'self.graphic')).toContainEqual(expect.objectContaining({ id: 186, height: 92 }));
        expect(ofType(seen, 'message.PlaySound')).toContainEqual(expect.objectContaining({ soundId: 2710, volume: 1 }));
        expect(self().savedMetadata.bindingNecklaceCrafts).toBe(14);
    });

    it('crumbles the necklace on its fifteenth craft', async () => {
        self().savedMetadata.bindingNecklaceCrafts = 1;
        carry([{ key: 'rs:earth_rune', amount: 10 }, { key: 'rs:earth_talisman' }, { key: 'rs:pure_essence', amount: 3 }]);
        const seen = await useOnAltar('rs:earth_rune');
        expect(said(seen)).toContain('Your Binding necklace has disintegrated.');
        expect(self().getEquippedItem('neck')).toBeNull();
        expect(count('rs:binding_necklace')).toBe(0);
        expect(count('rs:lava_rune')).toBe(3);
    });

    it('binds about half without it, from the rune used, and gives XP only for the runes made', async () => {
        carry([
            { key: 'rs:earth_rune', amount: 40 },
            { key: 'rs:earth_talisman', amount: 2 },
            { key: 'rs:pure_essence', amount: 20 },
        ]);
        const before = xp();
        const seen = await useOnAltar('rs:earth_rune');
        const made = count('rs:lava_rune');
        expect(made).toBeGreaterThan(0);
        expect(made).toBeLessThan(20);
        expect(count('rs:pure_essence')).toBe(0);
        expect(count('rs:earth_rune')).toBe(20);
        expect(count('rs:earth_talisman')).toBe(1);
        expect(xp() - before).toBeCloseTo(10.5 * made, 5);
        expect(said(seen)).toContain("You partially succeed to bind the temple's power into lava runes.");
        expect(ofType(seen, 'self.animation').map(o => o.id)).toContain(791);
    });

    it('names the talisman it lacks, and binds nothing', async () => {
        carry([
            { key: 'rs:fire_rune', amount: 5 },
            { key: 'rs:pure_essence', amount: 2 },
        ]);
        self().teleport(BY_EARTH_ALTAR);
        await time.advance(3);
        const seen = await useOnAltar('rs:fire_rune');
        expect(said(seen)).toContain('You need a fire talisman to bind lava runes.');
        expect(count('rs:pure_essence')).toBe(2);
        expect(ofType(seen, 'self.animation').map(o => o.id)).not.toContain(791);
    });

    it('binds mist runes from level 6, and steam runes at the water altar for 9.3 XP each', async () => {
        self().teleport(BY_WATER_ALTAR);
        trainedTo(self(), 'runecrafting', 6);
        self().equipment.set(2, { itemId: id('rs:binding_necklace'), amount: 1 });
        self().equipmentChanged();
        carry([{ key: 'rs:air_talisman' }, { key: 'rs:air_rune', amount: 5 }, { key: 'rs:pure_essence', amount: 2 }]);
        await time.advance(3);
        await useOnAltar('rs:air_talisman');
        expect(count('rs:mist_rune')).toBe(2);

        trainedTo(self(), 'runecrafting', 50);
        carry([{ key: 'rs:fire_talisman' }, { key: 'rs:fire_rune', amount: 5 }, { key: 'rs:pure_essence', amount: 2 }]);
        const before = xp();
        await useOnAltar('rs:fire_talisman');
        expect(count('rs:steam_rune')).toBe(2);
        expect(xp() - before).toBeCloseTo(18.6, 5);
    });
});
