import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Crafting's hand work as a player does it: gems cut with a chisel, an orb on a battlestaff, an amulet strung, clay
 * softened, a pot thrown on Barbarian Village's wheel and fired in its oven.
 */
describe('crafting', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.items.filter(item => item?.itemId === gameId(key)).length;
    const xp = () => self().skills.crafting.exp;

    const give = (...keys: string[]) => {
        // Nothing left open from the test before
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        for (const key of keys) {
            self().giveItem(gameId(key));
        }
    };

    const useOn = async (used: string, on: string) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(used))}`, 'Use');
        await time.advance(1);
        const target = `item:${self().inventory.findIndex(gameId(on))}`;
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
        await time.advance(2);
    };

    /** Uses a held item on the object at a tile (a wheel or an oven has no options of its own to find it by). */
    const useOnObject = async (used: string, objectId: number, x: number, y: number) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(used))}`, 'Use');
        await time.advance(1);
        const ref = `object:${objectId}@${x},${y}`;
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 66 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { crafting: 60 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cuts three sapphires with Make 5, as many as there are', async () => {
        give('rs:chisel', 'rs:uncut_sapphire', 'rs:uncut_sapphire', 'rs:uncut_sapphire');
        const before = xp();
        await useOn('rs:chisel', 'rs:uncut_sapphire');
        // The one-item chatbox (309): Make 5
        await player.click(`widget:${(309 << 16) | 5}`);
        for (let tick = 0; tick < 40 && count('rs:sapphire') < 3; tick++) {
            await time.advance(1);
        }
        expect(count('rs:sapphire')).toBe(3);
        expect(xp() - before).toBeCloseTo(150);
    });

    it("cuts every sapphire held with 309's Make All", async () => {
        give('rs:chisel', ...Array.from({ length: 7 }, () => 'rs:uncut_sapphire'));
        await useOn('rs:chisel', 'rs:uncut_sapphire');
        // 309's first link reads "Make All" in the 435 cache (Make All, X, 5, 1)
        await player.click(`widget:${(309 << 16) | 3}`);
        for (let tick = 0; tick < 80 && count('rs:sapphire') < 7; tick++) {
            await time.advance(1);
        }
        expect(count('rs:sapphire')).toBe(7);
        expect((await player.look(0)).interfaces.chatbox).not.toBe(309);
    });

    it('puts a water orb on a battlestaff', async () => {
        give('rs:water_orb', 'rs:battlestaff');
        await useOn('rs:water_orb', 'rs:battlestaff');
        expect(count('rs:water_battlestaff')).toBe(1);
    });

    it('strings a gold amulet', async () => {
        give('rs:gold_amulet', 'rs:ball_of_wool');
        await useOn('rs:ball_of_wool', 'rs:gold_amulet');
        expect(count('rs:gold_amulet:1692')).toBe(1);
    });

    it('softens clay, throws a pot and fires it', async () => {
        give('rs:clay', 'rs:bucket_of_water');
        await useOn('rs:bucket_of_water', 'rs:clay');
        await time.advance(3);
        expect(count('rs:soft_clay')).toBe(1);
        expect(count('rs:bucket')).toBe(1);

        self().teleport(new Position(3086, 3410, 0));
        await time.advance(6);
        await useOnObject('rs:soft_clay', 2642, 3087, 3410);
        for (
            let tick = 0;
            tick < 20 && (await player.look(0)).interfaces.chatbox !== 305 && (await player.look(0)).interfaces.chatbox !== 306;
            tick++
        ) {
            await time.advance(1);
        }
        // Five pieces (306): the pot's Make 1
        await player.click(`widget:${(306 << 16) | 10}`);
        for (let tick = 0; tick < 15 && count('rs:unfired_pot') < 1; tick++) {
            await time.advance(1);
        }
        expect(count('rs:unfired_pot')).toBe(1);

        await useOnObject('rs:unfired_pot', 11601, 3084, 3407);
        for (let tick = 0; tick < 20 && count('rs:unfired_pot') > 0; tick++) {
            await time.advance(1);
        }
        const chat = (await player.look(1)).chat.map(line => line.text);
        expect(chat).toContain('The Pot hardens in the oven.');
        expect(count('rs:pot') + (chat.includes('The Pot cracks in the oven.') ? 1 : 0)).toBe(1);
    });

    it('sews a leather body with Make 1, and five pairs of gloves with Make 5, using up a reel of thread', async () => {
        give('rs:needle', 'rs:thread', 'rs:thread', 'rs:leather', 'rs:leather', 'rs:leather', 'rs:leather', 'rs:leather', 'rs:leather');
        await useOn('rs:needle', 'rs:leather');
        await time.advance(2);
        // The leather screen (154): the body's Make 1
        await player.click(`widget:${(154 << 16) | 112}`);
        await time.advance(4);
        expect(count('rs:leather_body')).toBe(1);
        await useOn('rs:needle', 'rs:leather');
        await time.advance(2);
        // The gloves' Make 5
        await player.click(`widget:${(154 << 16) | 114}`);
        for (let tick = 0; tick < 30 && count('rs:leather_gloves') < 5; tick++) {
            await time.advance(1);
        }
        expect(count('rs:leather_gloves')).toBe(5);
        expect(count('rs:thread')).toBe(1);
    });

    it('blows a vial from molten glass', async () => {
        give('rs:glassblowing_pipe', 'rs:molten_glass');
        await useOn('rs:glassblowing_pipe', 'rs:molten_glass');
        await time.advance(2);
        // The glassblowing screen (137): the vial's Make 1
        await player.click(`widget:${(137 << 16) | 12}`);
        await time.advance(4);
        expect(count('rs:vial')).toBe(1);
        expect(count('rs:molten_glass')).toBe(0);
    });

    it("melts soda ash and sand into glass at Lumbridge's furnace", async () => {
        give('rs:soda_ash', 'rs:bucket_of_sand');
        self().teleport(new Position(3227, 3254, 0));
        await time.advance(6);
        await useOnObject('rs:soda_ash', 11666, 3226, 3256);
        for (let tick = 0; tick < 15 && count('rs:molten_glass') < 1; tick++) {
            await time.advance(1);
        }
        expect(count('rs:molten_glass')).toBe(1);
        expect(count('rs:bucket')).toBe(1);
    });

    it('makes a sapphire ring at the furnace with a ring mould', async () => {
        give('rs:ring_mould', 'rs:gold_bar', 'rs:sapphire', 'rs:gold_bar');
        self().teleport(new Position(3227, 3254, 0));
        await time.advance(4);
        await useOnObject('rs:gold_bar', 11666, 3226, 3256);
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 446; tick++) {
            await time.advance(1);
        }
        // The jewellery screen (446): the rings' second piece, the sapphire ring, Make 1
        await player.click(`widget:${(446 << 16) | 81}`);
        for (let tick = 0; tick < 10 && count('rs:sapphire_ring') < 1; tick++) {
            await time.advance(1);
        }
        expect(count('rs:sapphire_ring')).toBe(1);
        expect(count('rs:sapphire')).toBe(0);
        expect(count('rs:gold_bar')).toBe(1);
    });

    it('studs a leather body', async () => {
        give('rs:steel_studs', 'rs:leather_body');
        await useOn('rs:steel_studs', 'rs:leather_body');
        expect(count('rs:studded_body')).toBe(1);
    });

    it('sews a snakeskin body from fifteen skins', async () => {
        give('rs:needle', 'rs:thread', ...Array.from({ length: 15 }, () => 'rs:snakeskin'));
        await useOn('rs:needle', 'rs:snakeskin');
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.chatbox !== 306; tick++) {
            await time.advance(1);
        }
        // Five pieces (306): the body, last, Make 1
        await player.click(`widget:${(306 << 16) | 26}`);
        for (let tick = 0; tick < 10 && count('rs:snakeskin_body') < 1; tick++) {
            await time.advance(1);
        }
        expect(count('rs:snakeskin_body')).toBe(1);
        expect(count('rs:snakeskin')).toBe(0);
    });

    it('casts a tiara from silver at the furnace', async () => {
        give('rs:tiara_mould', 'rs:silver_bar');
        self().teleport(new Position(3227, 3254, 0));
        await time.advance(4);
        await useOnObject('rs:silver_bar', 11666, 3226, 3256);
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 438; tick++) {
            await time.advance(1);
        }
        // The silver casting screen (438): the tiara, fifth, Make 1
        await player.click(`widget:${(438 << 16) | 138}`);
        for (let tick = 0; tick < 10 && count('rs:tiara') < 1; tick++) {
            await time.advance(1);
        }
        expect(count('rs:tiara')).toBe(1);
        expect(count('rs:silver_bar')).toBe(0);
    });
});
