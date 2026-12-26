import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { fillPack } from './util/full-pack';

const SPELLBOOK = 192;
const MAGIC_TAB = 6;
const INVENTORY_TAB = 3;
const HIGH_ALCHEMY = 26;
/** human_casttelegrab. */
const CAST_TELEGRAB = 723;

/**
 * The standard spellbook's spells that are not for fighting, cast as a player casts them: the spell picked on the
 * magic tab, then the item it is cast on (or, for Bones to Bananas, the spell alone).
 */
describe('the spells that are not for fighting', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === gameId(key))
            .reduce((sum, item) => sum + (item?.amount ?? 0), 0);

    const give = (items: Record<string, number>) => {
        self().inventory.clear();
        for (const [key, amount] of Object.entries(items)) {
            const details = { itemId: gameId(key), amount };
            if (amount > 1 && !key.endsWith('_rune') && key !== 'rs:coins') {
                for (let each = 0; each < amount; each++) {
                    self().giveItem(gameId(key));
                }
            } else {
                self().giveItem(details);
            }
        }
    };

    /** Picks the spell on the magic tab and, given an item, casts it on that item. */
    const castOn = async (button: number, itemKey?: string) => {
        const spell = `widget:${(SPELLBOOK << 16) | button}`;
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.scroll(spell);
        await player.click(spell);
        await time.advance(1);
        if (itemKey) {
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            const slot = self().inventory.findIndex(gameId(itemKey));
            const menu = await player.menuFor(`item:${slot}`);
            const row = menu.menu.find(each => each.option.startsWith('Cast'))!;
            await player.click(`item:${slot}`, row.option);
        }
        await time.advance(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 33 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { magic: 99, smithing: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns an item into six tenths of its value with High Level Alchemy', async () => {
        give({ 'rs:nature_rune': 5, 'rs:fire_rune': 20, 'rs:steel_platebody': 1 });
        const before = self().skills.magic.exp;
        const heard = jest.spyOn(self().outgoingPackets, 'playSound');
        await castOn(26, 'rs:steel_platebody');
        // Seven cycles after the hands go up, in 200 castings of 201 recorded (OSRS 1757 t17708 and others)
        expect(heard.mock.calls).toContainEqual([97, 1, 7]);
        heard.mockRestore();
        expect(count('rs:steel_platebody')).toBe(0);
        expect(count('rs:coins')).toBe(1200);
        expect(count('rs:nature_rune')).toBe(4);
        expect(count('rs:fire_rune')).toBe(15);
        expect(self().skills.magic.exp - before).toBeCloseTo(65);
    });

    it('enchants a sapphire ring into a ring of recoil', async () => {
        give({ 'rs:water_rune': 2, 'rs:cosmic_rune': 2, 'rs:sapphire_ring': 1 });
        await castOn(3, 'rs:sapphire_ring');
        expect(count('rs:ring_of_recoil')).toBe(1);
        expect(count('rs:sapphire_ring')).toBe(0);
    });

    it('superheats iron ore with coal into a steel bar', async () => {
        give({ 'rs:nature_rune': 2, 'rs:fire_rune': 8, 'rs:iron_ore': 1, 'rs:coal': 2 });
        const smithing = self().skills.smithing.exp;
        await castOn(21, 'rs:iron_ore');
        expect(count('rs:steel_bar')).toBe(1);
        expect(count('rs:coal')).toBe(0);
        expect(self().skills.smithing.exp - smithing).toBeCloseTo(17.5);
    });

    it('turns every bone held into a banana', async () => {
        give({ 'rs:earth_rune': 2, 'rs:water_rune': 2, 'rs:nature_rune': 1, 'rs:bones': 3 });
        await castOn(7);
        expect(count('rs:banana')).toBe(3);
        expect(count('rs:bones')).toBe(0);
    });

    it('leaves a quest item and a kitten as they are, spending no rune', async () => {
        give({ 'rs:nature_rune': 2, 'rs:fire_rune': 10, 'rs:research_package': 1, 'rs:pet_kitten': 1 });
        const said = jest.spyOn(self(), 'sendMessage');
        await castOn(HIGH_ALCHEMY, 'rs:research_package');
        await castOn(HIGH_ALCHEMY, 'rs:pet_kitten');
        expect(said.mock.calls.map(([line]) => line)).toEqual([
            'You cannot use alchemy on that item.',
            "You can't do that to a defenceless kitten!",
        ]);
        said.mockRestore();
        expect(['rs:nature_rune', 'rs:fire_rune', 'rs:research_package', 'rs:pet_kitten'].map(count)).toEqual([2, 10, 1, 1]);
    });

    /** Picks Telekinetic Grab and casts it on the item lying in view. */
    const grab = async (key: string, ticks = 8) => {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | 16}`);
        await time.advance(1);
        const ground = (await player.look(18)).groundItems.find(item => item.id === gameId(key))!;
        await player.click(ground.ref, (await player.menuFor(ground.ref)).menu.find(each => each.option.startsWith('Cast'))!.option);
        await time.advance(ticks);
    };

    describe('Telekinetic Grab', () => {
        const SPOT = new Position(3222, 3222, 0);
        const onSpot = (key: string) =>
            self()
                .instance.getTileModifications(SPOT)
                .mods.worldItems.filter(item => item.itemId === gameId(key));
        const lay = async (key: string) => {
            self().instance.spawnWorldItem(gameId(key), SPOT, { expires: 500 });
            await time.advance(2);
        };
        it('fetches an item off the ground from a distance, and holds the caster six ticks', async () => {
            give({ 'rs:air_rune': 1, 'rs:law_rune': 1 });
            await lay('rs:bronze_dagger');
            await grab('rs:bronze_dagger', 0);
            let cast = -1;
            let fetched = -1;
            let free = -1;
            for (let tick = 0; tick < 10; tick++) {
                const { observations } = await time.advance(1);
                if (observations.some(o => o.type === 'self.animation' && o.id === CAST_TELEGRAB)) {
                    cast = tick;
                    const heard = observations.filter(o => o.type.startsWith('message.PlaySound')).map(o => Number(o.soundId));
                    // telegrab_cast_and_fire, and telegrab_hit at the item
                    expect(heard).toEqual(expect.arrayContaining([3006, 3007]));
                }
                if (fetched < 0 && count('rs:bronze_dagger') === 1) fetched = tick;
                if (cast >= 0 && free < 0 && !self().delayManager.isDelayed()) free = tick;
            }
            // p_delay(2) and p_delay(1): free as the fifth tick after the cast ends, so a click is played in the sixth
            expect([fetched - cast, free - cast]).toEqual([3, 5]);
            // Fetched by the spell, not picked up: the player never stood on it
            expect(self().position.equals(SPOT)).toBe(false);
        });

        it('leaves the item lying when the pack fills while the spell flies', async () => {
            give({ 'rs:air_rune': 1, 'rs:law_rune': 1 });
            await lay('rs:bronze_dagger');
            await grab('rs:bronze_dagger', 1);
            fillPack(self());
            await time.advance(6);
            expect(count('rs:bronze_dagger')).toBe(0);
            expect(onSpot('rs:bronze_dagger')).toHaveLength(1);
        });

        it('walks up to an item too far to grab, and no nearer than ten tiles', async () => {
            give({ 'rs:air_rune': 1, 'rs:law_rune': 1 });
            self().teleport(new Position(3222, 3218, 0));
            // To the north, where the view reaches farthest
            const spot = new Position(3222, 3230, 0);
            self().instance.spawnWorldItem(gameId('rs:iron_dagger'), spot, { expires: 500 });
            await time.advance(2);
            await grab('rs:iron_dagger', 14);
            expect(count('rs:iron_dagger')).toBe(1);
            expect(self().position).toMatchObject({ x: 3222, y: 3220 });
        });

        it("refuses to grab or to alchemise the ghost's skull, the runes kept", async () => {
            const skull = 'rs:ghosts_skull';
            const said = jest.spyOn(self(), 'sendMessage');
            give({ 'rs:air_rune': 1, 'rs:law_rune': 1, 'rs:nature_rune': 1, 'rs:fire_rune': 5 });
            self().instance.spawnWorldItem(gameId(skull), new Position(self().position.x + 2, self().position.y, 0), { expires: 500 });
            await time.advance(2);
            await grab(skull);
            expect(said.mock.calls.map(([line]) => line)).toContain("I can't use Telekinetic Grab on this object.");
            self().giveItem(gameId(skull));
            await castOn(26, skull);
            expect(said.mock.calls.map(([line]) => line)).toContain('You cannot use alchemy on that item.');
            said.mockRestore();
            expect([count(skull), count('rs:law_rune'), count('rs:nature_rune')]).toEqual([1, 1, 1]);
        });
    });

    it('charges an orb at the water obelisk', async () => {
        give({ 'rs:water_rune': 30, 'rs:cosmic_rune': 3, 'rs:unpowered_orb': 1 });
        self().teleport(new Position(2843, 3424, 0));
        await time.advance(6);
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | 27}`);
        await time.advance(1);
        const obelisk = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === 2151)!;
        const row = (await player.menuFor(obelisk.ref)).menu.find(each => each.option.startsWith('Cast'))!;
        await player.click(obelisk.ref, row.option);
        await time.advance(8);
        expect(count('rs:water_orb')).toBe(1);
        expect(count('rs:unpowered_orb')).toBe(0);
        expect(count('rs:water_rune')).toBe(0);
    });

    it('superheats iron ore alone into an iron bar, and tin ore into bronze', async () => {
        give({ 'rs:nature_rune': 4, 'rs:fire_rune': 16, 'rs:iron_ore': 1, 'rs:tin_ore': 1, 'rs:copper_ore': 1 });
        await castOn(21, 'rs:iron_ore');
        expect(count('rs:iron_bar')).toBe(1);
        expect(count('rs:steel_bar')).toBe(0);
        await castOn(21, 'rs:tin_ore');
        expect(count('rs:bronze_bar')).toBe(1);
        expect(count('rs:tin_ore') + count('rs:copper_ore')).toBe(0);
    });

    it('puts the player back on the spellbook after a cast', async () => {
        give({ 'rs:nature_rune': 1, 'rs:fire_rune': 5, 'rs:steel_platebody': 1 });
        await castOn(26, 'rs:steel_platebody');
        expect((await player.look(0)).interfaces.currentTab).toBe(MAGIC_TAB);
    });

    it('holds the caster five ticks after High Level Alchemy, dropping a cast clicked meanwhile', async () => {
        give({ 'rs:nature_rune': 3, 'rs:fire_rune': 15, 'rs:steel_platebody': 2 });
        const plates = () => count('rs:steel_platebody');
        /** The spell picked and cast on a platebody, as the player clicks it: four ticks of clicking. */
        const clickAlch = async () => {
            await player.openTab(MAGIC_TAB);
            await time.advance(1);
            await player.click(`widget:${(SPELLBOOK << 16) | 26}`);
            await time.advance(1);
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            const slot = self().inventory.findIndex(gameId('rs:steel_platebody'));
            const menu = await player.menuFor(`item:${slot}`);
            await player.click(`item:${slot}`, menu.menu.find(each => each.option.startsWith('Cast'))!.option);
        };
        await clickAlch();
        for (let tick = 0; tick < 4 && plates() === 2; tick++) {
            await time.advance(1);
        }
        expect(plates()).toBe(1);
        const castTick = scene.world.currentTick;
        // Clicked again at once, it lands while the caster is still held, and is dropped rather than kept
        await clickAlch();
        await time.advance(1);
        expect(scene.world.currentTick - castTick).toBeLessThan(5);
        await time.advance(6);
        expect(plates()).toBe(1);
        // How long a cast holds the caster: five ticks to the next (p_delay(3), recorded 5)
        await clickAlch();
        let held = -1;
        for (let tick = 0; tick < 8 && held < 0; tick++) {
            await time.advance(1);
            if (plates() === 0) {
                const cast = scene.world.currentTick;
                while (self().delayManager.isDelayed()) {
                    await time.advance(1);
                }
                held = scene.world.currentTick - cast;
            }
        }
        expect(held).toBe(5);
    });

    it("enchants an onyx amulet with Lvl-6's own look", async () => {
        give({ 'rs:earth_rune': 20, 'rs:fire_rune': 20, 'rs:cosmic_rune': 1, 'rs:onyx_amulet:6581': 1 });
        const animation = jest.spyOn(self(), 'playAnimation');
        const graphic = jest.spyOn(self(), 'playGraphics');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await castOn(549, 'rs:onyx_amulet:6581');
            expect(count('rs:amulet_of_fury')).toBe(1);
            // human_enchantamuletlvl3, enchant_amulet2_lvl6 at 92, enchant_onyx_amulet
            expect(animation).toHaveBeenCalledWith(721);
            expect(graphic).toHaveBeenCalledWith(expect.objectContaining({ id: 452, height: 92 }));
            expect(sound.mock.calls.map(([id]) => id)).toContain(143);
        } finally {
            animation.mockRestore();
            graphic.mockRestore();
            sound.mockRestore();
        }
    });

    it('turns bones into peaches only once the spell is bought', async () => {
        give({ 'rs:earth_rune': 8, 'rs:water_rune': 8, 'rs:nature_rune': 4, 'rs:bones': 2 });
        delete self().savedMetadata.mta_bones_to_peaches;
        await castOn(559);
        expect(count('rs:bones')).toBe(2);
        expect(count('rs:nature_rune')).toBe(4);
        self().savedMetadata.mta_bones_to_peaches = true;
        await castOn(559);
        expect(count('rs:peach')).toBe(2);
        expect(count('rs:bones')).toBe(0);
        expect(count('rs:nature_rune')).toBe(2);
        delete self().savedMetadata.mta_bones_to_peaches;
    });

    it('enchants ten opal bolts a cast from the bolt screen, three ticks apart', async () => {
        give({ 'rs:air_rune': 10, 'rs:cosmic_rune': 5, 'rs:opal_bolt': 15 });
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.scroll(`widget:${(SPELLBOOK << 16) | 595}`);
        await player.click(`widget:${(SPELLBOOK << 16) | 595}`);
        for (let tick = 0; tick < 6 && (await player.look(0)).interfaces.screen !== 432; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).interfaces.screen).toBe(432);
        const animation = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        const chat = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        const before = self().skills.magic.exp;
        try {
            await player.click(`widget:${(432 << 16) | 93}`);
            let firstAt = -1;
            for (let tick = 0; tick < 4 && firstAt < 0; tick++) {
                await time.advance(1);
                if (count('rs:opal_bolts_e') > 0) {
                    firstAt = scene.world.currentTick;
                }
            }
            expect(count('rs:opal_bolts_e')).toBe(10);
            expect(count('rs:opal_bolt')).toBe(5);
            expect(count('rs:cosmic_rune')).toBe(4);
            expect(self().skills.magic.exp - before).toBeCloseTo(9);
            expect(animation).toHaveBeenCalledWith(4462);
            expect(sound.mock.calls.map(([id]) => id)).toContain(2921);
            expect(chat.mock.calls.map(([text]) => text)).toContain('The magic of the runes coaxes out the true nature of the gem tips.');
            // Clicked every tick: the clicks in between are dropped and the next cast lands three ticks after the first
            let secondAt = -1;
            for (let tick = 0; tick < 6 && secondAt < 0; tick++) {
                await player.click(`widget:${(432 << 16) | 93}`);
                await time.advance(1);
                if (count('rs:opal_bolts_e') > 10) {
                    secondAt = scene.world.currentTick;
                }
            }
            expect(count('rs:opal_bolts_e')).toBe(15);
            expect(secondAt - firstAt).toBe(3);
        } finally {
            animation.mockRestore();
            sound.mockRestore();
            chat.mockRestore();
        }
    });
});
