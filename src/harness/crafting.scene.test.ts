import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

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

    /** The world tick of every animation, sound and game message the player gets while `play` runs. */
    const timeline = async (play: () => Promise<void>) => {
        const events: { tick: number; what: string; detail: unknown }[] = [];
        const at = () => scene.world.currentTick;
        const animation = jest.spyOn(self(), 'playAnimation').mockName('anim');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        const message = jest.spyOn(self(), 'sendMessage');
        animation.mockImplementation(function (this: unknown, ...args) {
            events.push({ tick: at(), what: 'anim', detail: args[0] });
            return (jest.requireActual('@engine/world/actor/player/player').Player.prototype.playAnimation as Function).apply(self(), args);
        });
        sound.mockImplementation((...args) => {
            events.push({ tick: at(), what: 'sound', detail: [args[0], args[2]] });
        });
        message.mockImplementation((...args) => {
            events.push({ tick: at(), what: 'message', detail: args[0] });
            return Promise.resolve(true);
        });
        try {
            await play();
        } finally {
            animation.mockRestore();
            sound.mockRestore();
            message.mockRestore();
        }
        return events;
    };
    const ticksOf = (events: { tick: number; what: string; detail: unknown }[], what: string, detail?: (d: unknown) => boolean) =>
        events.filter(each => each.what === what && (!detail || detail(each.detail))).map(each => each.tick);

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

    it('dyes a red cape blue, and the blue one orange with the cape used on the dye', async () => {
        give('rs:blue_dye', 'rs:cape');
        const before = xp();
        await useOn('rs:blue_dye', 'rs:cape');
        expect(count('rs:cape:1021')).toBe(1);
        expect(count('rs:cape') + count('rs:blue_dye')).toBe(0);
        expect(xp() - before).toBeCloseTo(2.5);
        expect((await player.look(0)).chat.map(line => line.text)).toContain('You dye the red cape blue.');

        self().giveItem('rs:orange_dye');
        await useOn('rs:cape:1021', 'rs:orange_dye');
        expect(count('rs:cape:1031')).toBe(1);
        expect((await player.look(0)).chat.map(line => line.text)).toContain('You dye the blue cape orange.');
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
        const events = await timeline(async () => {
            // The jewellery screen (446): the rings' second piece, the sapphire ring, Make 1
            await player.click(`widget:${(446 << 16) | 81}`);
            for (let tick = 0; tick < 10 && count('rs:sapphire_ring') < 1; tick++) {
                await time.advance(1);
            }
        });
        expect(count('rs:sapphire_ring')).toBe(1);
        // Recorded: the furnace's animation and sound as the choice is played, the ring two ticks on (cap1150 t17598)
        const [chosen] = ticksOf(events, 'anim', d => d === 899);
        expect(ticksOf(events, 'anim', d => d === 899)).toEqual([chosen]);
        expect(ticksOf(events, 'sound')).toEqual([chosen]);
        expect(ticksOf(events, 'message', d => d === 'You make a sapphire ring.')).toEqual([chosen + 2]);
        expect(count('rs:sapphire')).toBe(0);
        expect(count('rs:gold_bar')).toBe(1);
    });

    /** Whether the client shows this text of the open screen: in no layer that is hidden. Its lines end in a written "\\n". */
    const shown = async (text: string) => {
        const { screen = [] } = (await player.interfaces()).widgets;
        return screen.some(widget => widget.visible && widget.text?.replace(/(\\n|\s)+/g, ' ').includes(text));
    };
    const openAtFurnace = async (bar: string, screen: number) => {
        self().teleport(new Position(3227, 3254, 0));
        await time.advance(4);
        await useOnObject(bar, 11666, 3226, 3256);
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== screen; tick++) {
            await time.advance(1);
        }
    };

    it('tells of the moulds that are missing, and of no other', async () => {
        give('rs:ring_mould', 'rs:gold_bar');
        await openAtFurnace('rs:gold_bar', 446);
        expect(await shown('You need a ring mould')).toBe(false);
        expect(await shown('You need a necklace mould')).toBe(true);
        expect(await shown('You need an amulet mould')).toBe(true);
        give('rs:rod_clay_mould', 'rs:silver_bar');
        await time.advance(1);
        await openAtFurnace('rs:silver_bar', 438);
        expect(await shown('Rod mould')).toBe(false);
        for (const mould of [
            'a Holy Symbol mould',
            'Unholy Symbol mould',
            'sickle mould',
            'lightning rod mould',
            'Tiara Mould',
            'demonic sigil mould',
            'bolt mould',
        ]) {
            expect([mould, await shown(mould)]).toEqual([mould, true]);
        }
    });

    it.each([
        ['demonic sigils', 'rs:demonic_sigil_mould', 'rs:demonic_sigil', 158, 1],
        ['silver bolts', 'rs:bolt_mould', 'rs:silver_bolts_unf', 169, 10],
    ])('casts as many %s as its links say: X, ten, five and one', async (_, mould, product, link, each) => {
        for (const [offset, made] of [
            [0, 2],
            [1, 10],
            [2, 5],
            [3, 1],
        ]) {
            give(mould, ...Array.from({ length: 12 }, () => 'rs:silver_bar'));
            await openAtFurnace('rs:silver_bar', 438);
            await player.click(`widget:${(438 << 16) | (link + offset)}`);
            if (offset === 0) {
                await time.advance(1);
                await player.say('2');
            }
            await time.advance(made * 3 + 5);
            expect([offset, self().inventory.amount(gameId(product))]).toEqual([offset, made * each]);
        }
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

    it('casts a silvthrill rod only with its mithril bar and sapphire, which go into it', async () => {
        for (const rest of [[], ['rs:mithril_bar', 'rs:sapphire']]) {
            give('rs:rod_clay_mould', 'rs:silver_bar', ...rest);
            self().teleport(new Position(3227, 3254, 0));
            await time.advance(4);
            await useOnObject('rs:silver_bar', 11666, 3226, 3256);
            for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 438; tick++) {
                await time.advance(1);
            }
            // The sixth of the silver casting screen, Make 1
            await player.click(`widget:${(438 << 16) | 150}`);
            await time.advance(6);
            expect(count('rs:silvthrill_rod:7637')).toBe(rest.length ? 1 : 0);
            expect(count('rs:silver_bar')).toBe(rest.length ? 0 : 1);
        }
        expect(count('rs:mithril_bar') + count('rs:sapphire')).toBe(0);
        expect(count('rs:rod_clay_mould')).toBe(1);
    });

    it('casts a tiara from silver at the furnace', async () => {
        give('rs:tiara_mould', 'rs:silver_bar');
        self().teleport(new Position(3227, 3254, 0));
        await time.advance(4);
        await useOnObject('rs:silver_bar', 11666, 3226, 3256);
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 438; tick++) {
            await time.advance(1);
        }
        const events = await timeline(async () => {
            // The silver casting screen (438): the tiara, fifth, Make 1
            await player.click(`widget:${(438 << 16) | 138}`);
            for (let tick = 0; tick < 10 && count('rs:tiara') < 1; tick++) {
                await time.advance(1);
            }
        });
        expect(count('rs:tiara')).toBe(1);
        // Recorded as the gold's (cap1846 t8851)
        const [chosen] = ticksOf(events, 'anim', d => d === 899);
        expect(ticksOf(events, 'anim', d => d === 899)).toEqual([chosen]);
        expect(ticksOf(events, 'message', d => d === 'You make a tiara.')).toEqual([chosen + 2]);
        expect(count('rs:silver_bar')).toBe(0);
    });

    it('blows glass at the recorded rhythm: the pipe at the choice, a piece two ticks on, then every three', async () => {
        give('rs:glassblowing_pipe', 'rs:molten_glass', 'rs:molten_glass', 'rs:molten_glass');
        await useOn('rs:glassblowing_pipe', 'rs:molten_glass');
        await time.advance(2);
        const events = await timeline(async () => {
            // The lantern lens's Make 5, with three glass
            await player.click(`widget:${(137 << 16) | (9 + 4 * 5 + 2)}`);
            for (let tick = 0; tick < 20 && count('rs:lantern_lens') < 3; tick++) {
                await time.advance(1);
            }
            await time.advance(3);
        });
        const made = ticksOf(events, 'message', d => d === 'You make a lantern lens.');
        const anims = ticksOf(events, 'anim', d => d === 884);
        expect(made.length).toBe(3);
        // The animation at the choice, then with each piece but the last (agility/cap1846)
        expect(anims).toEqual([made[0] - 2, made[0], made[1]]);
        expect([made[1] - made[0], made[2] - made[1]]).toEqual([3, 3]);
        // glassblowing (2724), delay 10, with every animation
        expect(events.filter(each => each.what === 'sound').map(each => [each.tick, ...(each.detail as number[])])).toEqual(
            anims.map(tick => [tick, 2724, 10]),
        );
    });

    it('throws as many pots as chosen on the wheel, at the recorded rhythm', async () => {
        give('rs:soft_clay', 'rs:soft_clay');
        self().teleport(new Position(3086, 3410, 0));
        await time.advance(6);
        await useOnObject('rs:soft_clay', 2642, 3087, 3410);
        for (let tick = 0; tick < 20 && (await player.look(0)).interfaces.chatbox !== 306; tick++) {
            await time.advance(1);
        }
        const events = await timeline(async () => {
            // The bowl's Make 5 (306: the third piece), with two soft clay
            await player.click(`widget:${(306 << 16) | 17}`);
            for (let tick = 0; tick < 15 && count('rs:soft_clay') > 0; tick++) {
                await time.advance(1);
            }
            await time.advance(3);
        });
        const made = ticksOf(events, 'message', d => typeof d === 'string' && d.startsWith('You make the clay into'));
        expect(made.length).toBe(2);
        // Recorded: the wheel's 883 and 2588 at the choice and with the first bowl, the second bowl 3 ticks on
        // (agility/cap1757 t8428-8433)
        expect(ticksOf(events, 'anim', d => d === 883)).toEqual([made[0] - 2, made[0]]);
        expect(made[1] - made[0]).toBe(3);
    });

    it('says the piece, with its capitals, and then the reel used up', async () => {
        give('rs:needle', 'rs:thread', 'rs:thread', ...Array.from({ length: 5 }, () => 'rs:leather'));
        const events = await timeline(async () => {
            await useOn('rs:needle', 'rs:leather');
            await time.advance(2);
            // The leather screen (154): the body's Make 10
            await player.click(`widget:${(154 << 16) | 110}`);
            for (let tick = 0; tick < 30 && count('rs:leather_body') < 5; tick++) {
                await time.advance(1);
            }
        });
        const lines = events.filter(each => each.what === 'message').map(each => each.detail);
        const used = lines.indexOf('You use up one of your reels of thread.');
        expect(used).toBeGreaterThan(0);
        expect(lines[used - 1]).toBe('You make a Leather Body.');
    });

    it('cuts the first gem a tick after the choice, then one every two ticks', async () => {
        give('rs:chisel', 'rs:uncut_sapphire', 'rs:uncut_sapphire', 'rs:uncut_sapphire');
        await useOn('rs:chisel', 'rs:uncut_sapphire');
        // The tick the choice is played in: the one the chatbox closes in
        let chosen = -1;
        void self()
            .interfaceState.widgetClosed('chatbox')
            .then(() => {
                chosen = scene.world.currentTick;
            });
        const events = await timeline(async () => {
            await player.click(`widget:${(309 << 16) | 5}`);
            for (let tick = 0; tick < 20 && count('rs:sapphire') < 3; tick++) {
                await time.advance(1);
            }
        });
        const cuts = ticksOf(events, 'message', d => d === 'You cut the sapphire.');
        expect(cuts.length).toBe(3);
        // r227/cap1875 t18→19, 83→84 (every click that reached the server in its own tick), agility/cap1102 t1442→1443
        expect(cuts[0] - chosen).toBe(1);
        expect([cuts[1] - cuts[0], cuts[2] - cuts[1]]).toEqual([2, 2]);
    });

    it('hears a gem smash with the chisel that smashes it, and only then', async () => {
        const { skills } = self();
        const { level, exp } = skills.crafting;
        Object.assign(skills.crafting, { level: 1, exp: 0 });
        const seen: Observation[] = [];
        const ticks = (type: string, fits: (seen: Observation) => boolean): number[] =>
            seen.filter(each => each.type === type && fits(each)).map(({ tick }) => Number(tick));
        const smashes = () =>
            ticks('message.ReceiveChatboxMessage', ({ message }) =>
                String(message).startsWith('You mis-hit the chisel and smash the opal'),
            );
        for (let batch = 0; batch < 5 && !smashes().length; batch++) {
            give('rs:chisel', ...Array.from({ length: 5 }, () => 'rs:uncut_opal'));
            await useOn('rs:chisel', 'rs:uncut_opal');
            await player.click(`widget:${(309 << 16) | 5}`);
            seen.push(...(await time.advance(14)).observations);
        }
        Object.assign(skills.crafting, { level, exp });
        expect(smashes().length).toBeGreaterThan(0);
        // chisel and smash_gem in one tick (OSRS 1846 t8529)
        expect(ticks('message.PlaySound', ({ soundId }) => soundId === 2589)).toEqual(smashes());
        expect(ticks('message.PlaySound', ({ soundId }) => soundId === 2586)).toEqual(expect.arrayContaining(smashes()));
    });

    it('spins willow roots into a crossbow string', async () => {
        self().interfaceState.closeAllSlots();
        give('rs:willow_roots');
        self().teleport(new Position(3209, 3213, 1));
        await time.advance(6);
        await player.click('object:2644@3209,3212', 'Spin');
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 459; tick++) {
            await time.advance(1);
        }
        await player.click(`widget:${(459 << 16) | 121}`);
        await time.advance(4);
        expect([count('rs:willow_roots'), count('rs:crossbow_string')]).toEqual([0, 1]);
    });

    it('says the level a bow string needs, in a box, and leaves the flax (OSRS cap69 t966, at this wheel)', async () => {
        give('rs:flax');
        const { skills } = self();
        const { level, exp } = skills.crafting;
        Object.assign(skills.crafting, { level: 9, exp: skills.getExpForLevel(9) });
        const messages = jest.spyOn(self(), 'sendMessage');
        try {
            await player.click('object:2644@3209,3212', 'Spin');
            for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 459; tick++) {
                await time.advance(1);
            }
            await player.click(`widget:${(459 << 16) | 95}`);
            await time.advance(3);
            expect(messages.mock.calls).toEqual([['You need level 10 Crafting to make that.', true]]);
            expect([count('rs:flax'), count('rs:bow_string')]).toEqual([1, 0]);
        } finally {
            messages.mockRestore();
            Object.assign(skills.crafting, { level, exp });
            self().interfaceState.closeAllSlots();
        }
    });

    it('spins at the recorded rhythm: the wheel at the choice, a ball two ticks on, then every three (r227/cap1718 t7454)', async () => {
        give('rs:wool', 'rs:wool', 'rs:wool');
        self().teleport(new Position(3209, 3213, 1));
        await time.advance(6);
        await player.click('object:2644@3209,3212', 'Spin');
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 459; tick++) {
            await time.advance(1);
        }
        const balls: number[] = [];
        let had = 0;
        const events = await timeline(async () => {
            await player.click(`widget:${(459 << 16) | 99}`);
            for (let tick = 0; tick < 12; tick++) {
                await time.advance(1);
                if (count('rs:ball_of_wool') > had) {
                    had++;
                    balls.push(scene.world.currentTick);
                }
            }
        });
        const turns = ticksOf(events, 'anim', d => d === 894);
        expect(turns.map(tick => tick - turns[0])).toEqual([0, 2, 5]);
        // The choice comes in between two ticks, and is played in the one after
        expect(balls.map(tick => tick - (turns[0] + 1))).toEqual([2, 5, 8]);
    });

    it('turns the wheel with every ball spun, and says nothing when the player walks off', async () => {
        give('rs:wool', 'rs:wool', 'rs:wool');
        self().teleport(new Position(3209, 3213, 1));
        await time.advance(6);
        const wheelAnimations = jest.spyOn(self().outgoingPackets, 'animateLocationObject');
        const messages = jest.spyOn(self(), 'sendMessage');
        try {
            await player.click('object:2644@3209,3212', 'Spin');
            for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.screen !== 459; tick++) {
                await time.advance(1);
            }
            // Spin five: three wool, walked off after the first
            await player.click(`widget:${(459 << 16) | 99}`);
            for (let tick = 0; tick < 6 && count('rs:ball_of_wool') < 1; tick++) {
                await time.advance(1);
            }
            expect(count('rs:ball_of_wool')).toBe(1);
            // The wheel's own turning, loc animation 466
            expect(wheelAnimations.mock.calls.some(([object, , animation]) => object.objectId === 2644 && animation === 466)).toBe(true);
            await player.walkTo(3210, 3215);
            await time.advance(6);
            expect(count('rs:ball_of_wool')).toBeLessThan(3);
            expect(messages.mock.calls.map(([text]) => String(text)).filter(text => /interrupted|cancelled/i.test(text))).toEqual([]);
        } finally {
            wheelAnimations.mockRestore();
            messages.mockRestore();
        }
    });

    describe('a chisel on shells and limestone', () => {
        const level = (value: number) => trainedTo(self(), 'crafting', value);
        afterAll(() => level(60));

        it('makes a snelm of a round shell and a pointed one', async () => {
            give('rs:chisel', 'rs:blamish_myre_shell', 'rs:blamish_blue_shell:3361');
            level(15);
            const before = xp();
            const seen = await timeline(async () => {
                await useOn('rs:chisel', 'rs:blamish_myre_shell');
                await time.advance(2);
                await useOn('rs:chisel', 'rs:blamish_blue_shell:3361');
                await time.advance(2);
            });
            expect([count('rs:myre_snelm'), count('rs:bruise_blue_snelm:3343')]).toEqual([1, 1]);
            expect(xp() - before).toBeCloseTo(65);
            expect(seen.filter(event => event.what === 'anim').map(event => event.detail)).toEqual([1280, 1280]);
            expect(seen.filter(event => event.what === 'message').map(event => event.detail)).toEqual([
                'You chisel the shell into a helmet.',
                'You chisel the shell into a helmet.',
            ]);
        });

        it('carves limestone, always at level 40 and never below 12', async () => {
            give('rs:chisel', 'rs:limestone');
            level(11);
            await useOn('rs:chisel', 'rs:limestone');
            await time.advance(2);
            expect(count('rs:limestone')).toBe(1);

            give('rs:chisel', 'rs:limestone');
            level(40);
            const before = xp();
            await useOn('rs:chisel', 'rs:limestone');
            await time.advance(2);
            expect([count('rs:limestone_brick'), count('rs:limestone')]).toEqual([1, 0]);
            expect(xp() - before).toBeCloseTo(6);
        });
    });

    it("spins at Rellekka's wheel", async () => {
        // Open ground, all on one floor: the test before may have left the player up in the castle
        self().teleport(new Position(3222, 3218, 0));
        // It is for Fremenniks alone: one without the quest's levels, whose boxes would stand in the way
        Object.assign(self().getQuest('rs:the_fremennik_trials'), { progress: 'complete', complete: true });
        await time.advance(2);
        // A wheel is used from its south side only
        const wheel = { id: 4309, x: 3222, y: 3219 };
        await self().instance.spawnGameObject({ objectId: wheel.id, x: wheel.x, y: wheel.y, level: 0, type: 10, orientation: 0 });
        await time.advance(1);
        await clickInView(player, time, `object:${wheel.id}@${wheel.x},${wheel.y}`, 'Spin');
        const screen = async () => (await player.look(0)).interfaces.screen;
        for (let tick = 0; tick < 10 && (await screen()) !== 459; tick++) {
            await time.advance(1);
        }
        expect(await screen()).toBe(459);
        // The bow string's Make X
        give('rs:flax', 'rs:flax', 'rs:flax');
        self().interfaceState.openWidget(459, { slot: 'screen' });
        await time.advance(1);
        await player.click(`widget:${(459 << 16) | 92}`);
        await time.advance(1);
        await player.say('2');
        await time.advance(10);
        expect([count('rs:bow_string'), count('rs:flax')]).toEqual([2, 1]);
    });
});
