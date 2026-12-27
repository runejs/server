import { gameId } from '@engine/config/item-keys';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * Fletching as a player does it: a knife on logs and a pick in the "What would you like to make?" chatbox, a string on
 * a bow, feathers on shafts, arrowheads on headless arrows, feathers on dart tips.
 */
describe('fletching', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === gameId(key))
            .reduce((sum, item) => sum + (item?.amount ?? 0), 0);
    const xp = () => self().skills.fletching.exp;

    const give = (items: [string, number, boolean?][]) => {
        self().inventory.clear();
        for (const [key, amount, stacks] of items) {
            if (stacks) {
                self().giveItem({ itemId: gameId(key), amount });
            } else {
                for (let each = 0; each < amount; each++) {
                    self().giveItem(gameId(key));
                }
            }
        }
    };

    /** Uses one held item on another, as a player does: Use, then the other's Use row. */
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

    beforeAll(async () => {
        scene = await Scene.create({ seed: 47 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { fletching: 99, crafting: 99 },
            quests: { 'rs:big_chompy_bird_hunting': 1 },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cuts five shortbows with Make 5', async () => {
        give([
            ['rs:knife', 1],
            ['rs:logs', 6],
        ]);
        const before = xp();
        await useOn('rs:knife', 'rs:logs');
        // The four-choice chatbox (305, since the stock came in July 2006): shafts, shortbow, longbow, stock; the shortbow's Make 5
        await player.click(`widget:${(305 << 16) | 12}`);
        for (let tick = 0; tick < 30 && count('rs:shortbow_u') < 5; tick++) {
            await time.advance(1);
        }
        expect(count('rs:shortbow_u')).toBe(5);
        expect(count('rs:logs')).toBe(1);
        expect(xp() - before).toBeCloseTo(25);
    });

    it('cuts arrow shafts with Make 1', async () => {
        await useOn('rs:knife', 'rs:logs');
        const sounds = jest.spyOn(self().outgoingPackets, 'playSound');
        await player.click(`widget:${(305 << 16) | 9}`);
        await time.advance(4);
        // The knife's three strokes: OSRS sends none for them, as its cache has them on the movement itself
        expect(sounds.mock.calls).toEqual([16, 35, 54].map(delay => [2605, 1, delay]));
        sounds.mockRestore();
        expect(count('rs:arrow_shaft')).toBe(15);
        expect(count('rs:logs')).toBe(0);
    });

    it("cuts at the recorded rhythm: the knife's animation at the choice, a cut two ticks on, then every three", async () => {
        give([
            ['rs:knife', 1],
            ['rs:logs', 3],
        ]);
        await useOn('rs:knife', 'rs:logs');
        const animations: number[] = [];
        const cuts: number[] = [];
        const said: string[] = [];
        const heard: Observation[] = [];
        const at = () => scene.world.currentTick;
        const animation = jest.spyOn(self(), 'playAnimation');
        const message = jest.spyOn(self(), 'sendMessage');
        animation.mockImplementation(function (this: unknown, ...args) {
            animations.push(at());
            return (jest.requireActual('@engine/world/actor/player/player').Player.prototype.playAnimation as Function).apply(self(), args);
        });
        message.mockImplementation(text => {
            said.push(String(text));
            if (text === 'You carefully cut the wood into a shortbow.') {
                cuts.push(at());
            }
            return Promise.resolve(true);
        });
        // The tick the choice is played in: the one the chatbox closes in
        let chosen = -1;
        void self()
            .interfaceState.widgetClosed('chatbox')
            .then(() => {
                chosen = at();
            });
        try {
            // The shortbow's Make 5 in the four-choice chatbox, with three logs
            await player.click(`widget:${(305 << 16) | 12}`);
            for (let tick = 0; tick < 15 && count('rs:logs') > 0; tick++) {
                heard.push(...(await time.advance(1)).observations.filter(each => each.type === 'message.PlaySound'));
            }
            await time.advance(3);
        } finally {
            animation.mockRestore();
            message.mockRestore();
        }
        expect(count('rs:shortbow_u')).toBe(3);
        // dialogue/cap1140 t16799: anim 16799, cuts 16801, 16804; nothing starts after the last
        expect(animations.map(tick => tick - chosen)).toEqual([0, 2, 5]);
        expect(cuts.map(tick => tick - chosen)).toEqual([2, 5, 8]);
        // Five were asked for
        expect(said.at(-1)).toBe('You have run out of logs.');
        // `fletch`, three strokes with each movement, where OSRS's cache hangs them on it
        expect(heard.map(each => [Number(each.soundId), Number(each.delay)])).toEqual(
            animations.flatMap(() => [16, 35, 54].map(delay => [2605, delay])),
        );
    });

    it('says the level a bow needs beside the logs and the bow, and leaves the logs whole', async () => {
        give([
            ['rs:knife', 1],
            ['rs:oak_logs', 2],
        ]);
        const { skills } = self();
        const { level, exp } = skills.fletching;
        Object.assign(skills.fletching, { level: 24, exp: skills.getExpForLevel(24) });
        try {
            await useOn('rs:knife', 'rs:oak_logs');
            // Shortbow, longbow and stock (304): the longbow's Make 1
            await player.click(`widget:${(304 << 16) | 12}`);
            // The box with two items, for two lines
            for (let tick = 0; tick < 5 && (await player.look(0)).interfaces.chatbox !== 102; tick++) {
                await time.advance(1);
            }
            const lines = ((await player.interfaces()).widgets.chatbox ?? []).map(({ text }) => text ?? '').filter(Boolean);
            // Listed by the interface's children, not from the top
            expect(lines).toEqual(expect.arrayContaining(['You need a Fletching level of at least 25 to make', 'an oak longbow.']));
            expect(count('rs:oak_logs')).toBe(2);
        } finally {
            Object.assign(skills.fletching, { level, exp });
            await player.walkTo(3222, 3219);
            await time.advance(3);
        }
    });

    it('strings a shortbow', async () => {
        give([
            ['rs:shortbow_u', 1],
            ['rs:bow_string', 1],
        ]);
        const sounds = jest.spyOn(self().outgoingPackets, 'playSound');
        await useOn('rs:bow_string', 'rs:shortbow_u');
        // Neither the recordings nor Lost City have a sound for it
        expect(sounds).not.toHaveBeenCalled();
        sounds.mockRestore();
        expect(count('rs:shortbow')).toBe(1);
        expect(count('rs:bow_string')).toBe(0);
    });

    it('feathers fifteen shafts, then heads them with bronze', async () => {
        give([
            ['rs:arrow_shaft', 20, true],
            ['rs:feather', 20, true],
            ['rs:bronze_arrowtips', 20, true],
        ]);
        const before = xp();
        await useOn('rs:feather', 'rs:arrow_shaft');
        expect(count('rs:headless_arrow')).toBe(15);
        await useOn('rs:bronze_arrowtips', 'rs:headless_arrow');
        expect(count('rs:bronze_arrow')).toBe(15);
        expect(count('rs:bronze_arrowtips')).toBe(5);
        expect(xp() - before).toBeCloseTo(15 + 15 * 1.3);
    });

    describe('with a full pack and more of both than a set uses', () => {
        /** Two stacks of forty and twenty-six jugs; what is held after, what lies underfoot, and what was said. */
        const fullPack = async (used: string, on: string, product: string) => {
            give([[used, 40, true], [on, 40, true], ...Array.from({ length: 26 }, (): [string, number] => ['rs:jug', 1])]);
            const before = xp();
            await useOn(used, on);
            const { mods } = self().instance.getTileModifications(self().position);
            const fallen = mods.worldItems.filter(item => item.itemId === gameId(product) && item.position.equals(self().position));
            return {
                held: [count(used), count(on), count(product)],
                fallen: fallen.reduce((sum, item) => sum + item.amount, 0),
                gained: xp() > before,
                chat: (await player.look(0)).chat.map(line => line.text),
            };
        };

        it.each([
            ['rs:feather', 'rs:arrow_shaft', 'rs:headless_arrow', 'You do not have enough inventory space for the headless arrows.'],
            ['rs:opal_bolt_tips', 'rs:bronze_bolt', 'rs:opal_bolt', 'You do not have enough inventory space for the tipped bolts.'],
            [
                'rs:feather',
                'rs:bronze_dart_tip',
                'rs:bronze_dart',
                "You'll need to clear some space in your inventory for the darts before you start",
            ],
            ['rs:feather', 'rs:ogre_arrow_shaft', 'rs:flighted_ogre_arrow', "You don't have enough inventory space to feather any shafts."],
        ])('%s on %s: refuses, and takes nothing', async (used, on, product, refusal) => {
            const { held, fallen, gained, chat } = await fullPack(used, on, product);
            expect({ held, fallen, gained }).toEqual({ held: [40, 40, 0], fallen: 0, gained: false });
            expect(chat).toContain(refusal);
        });

        it.each([
            ['rs:bronze_arrowtips', 'rs:headless_arrow', 'rs:bronze_arrow', 15],
            ['rs:feather', 'rs:bronze_bolts_unf', 'rs:bronze_bolt', 10],
            ['rs:wolfbone_arrowtips', 'rs:flighted_ogre_arrow', 'rs:ogre_arrow', 6],
        ])('%s on %s: the set falls at the feet', async (used, on, product, set) => {
            const { held, fallen, gained } = await fullPack(used, on, product);
            expect({ held, fallen, gained }).toEqual({ held: [40 - set, 40 - set, 0], fallen: set, gained: true });
        });
    });

    it('gives 9.5 XP for each barbed bolt', async () => {
        give([
            ['rs:barb_bolttips', 10, true],
            ['rs:bronze_bolt', 10, true],
        ]);
        const before = xp();
        await useOn('rs:barb_bolttips', 'rs:bronze_bolt');
        expect(count('rs:barbed_bolts')).toBe(10);
        expect(xp() - before).toBeCloseTo(95);
    });

    it('makes ten darts from tips and feathers', async () => {
        give([
            ['rs:bronze_dart_tip', 12, true],
            ['rs:feather', 12, true],
        ]);
        await useOn('rs:feather', 'rs:bronze_dart_tip');
        expect(count('rs:bronze_dart')).toBe(10);
        expect(count('rs:feather')).toBe(2);
    });

    it('feathers ten bronze bolts, cuts opal tips and tips the bolts', async () => {
        give([
            ['rs:bronze_bolts_unf', 12, true],
            ['rs:feather', 12, true],
            ['rs:chisel', 1],
            ['rs:opal', 1],
        ]);
        await useOn('rs:feather', 'rs:bronze_bolts_unf');
        expect(count('rs:bronze_bolt')).toBe(10);
        await useOn('rs:chisel', 'rs:opal');
        expect(count('rs:opal_bolt_tips')).toBe(12);
        await useOn('rs:opal_bolt_tips', 'rs:bronze_bolt');
        expect(count('rs:opal_bolt')).toBe(10);
        expect(count('rs:opal_bolt_tips')).toBe(2);
    });

    it('makes ogre arrows from achey logs, feathers and wolf bones', async () => {
        give([
            ['rs:knife', 1],
            ['rs:chisel', 1],
            ['rs:achey_logs', 1],
            ['rs:bones_wolf', 1],
            ['rs:feather', 30, true],
        ]);
        await useOn('rs:knife', 'rs:achey_logs');
        const shafts = count('rs:ogre_arrow_shaft');
        expect(shafts).toBeGreaterThanOrEqual(2);
        await useOn('rs:chisel', 'rs:bones_wolf');
        await useOn('rs:feather', 'rs:ogre_arrow_shaft');
        expect(count('rs:flighted_ogre_arrow')).toBe(Math.min(shafts, 6));
        await useOn('rs:wolfbone_arrowtips', 'rs:flighted_ogre_arrow');
        expect(count('rs:ogre_arrow')).toBeGreaterThanOrEqual(2);
    });

    it('cuts a wooden stock, puts bronze limbs on it with a hammer, and strings it', async () => {
        give([
            ['rs:knife', 1],
            ['rs:hammer', 1],
            ['rs:logs', 1],
            ['rs:bronze_limbs', 1],
            ['rs:crossbow_string', 1],
        ]);
        await useOn('rs:knife', 'rs:logs');
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.chatbox !== 305; tick++) {
            await time.advance(1);
        }
        // Four products for normal logs (305): the stock, last, Make 1
        await player.click(`widget:${(305 << 16) | 21}`);
        for (let tick = 0; tick < 8 && count('rs:wooden_stock') < 1; tick++) {
            await time.advance(1);
        }
        expect(count('rs:wooden_stock')).toBe(1);
        expect((await player.look(1)).chat.map(line => line.text)).toContain('You carefully cut the wood into a crossbow stock.');

        self().removeFirstItem('rs:hammer');
        await useOn('rs:wooden_stock', 'rs:bronze_limbs');
        await time.advance(2);
        expect((await player.look(1)).chat.map(line => line.text)).toContain("You'll need a hammer to do that.");
        expect(count('rs:wooden_stock')).toBe(1);
        self().giveItem('rs:hammer');
        await time.advance(1);

        const animation = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await useOn('rs:wooden_stock', 'rs:bronze_limbs');
            await time.advance(2);
            expect(count('rs:bronze_c_bow_u')).toBe(1);
            expect(animation).toHaveBeenCalledWith(4436);
            expect(sound.mock.calls.map(([id]) => id)).toContain(2922);
        } finally {
            animation.mockRestore();
            sound.mockRestore();
        }
        expect((await player.look(1)).chat.map(line => line.text)).toContain(
            'You attach the stock to the limbs and create an unstrung crossbow.',
        );

        await useOn('rs:crossbow_string', 'rs:bronze_c_bow_u');
        expect(count('rs:bronze_crossbow')).toBe(1);
        expect((await player.look(1)).chat.map(line => line.text)).toContain('You add a string to the crossbow.');
    });

    it('cuts opal tips with the opal-cutting animation and the chisel, and tips bronze bolts with barbs', async () => {
        give([
            ['rs:chisel', 1],
            ['rs:opal', 1],
            ['rs:barb_bolttips', 10, true],
            ['rs:bronze_bolt', 10, true],
        ]);
        const animation = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await useOn('rs:chisel', 'rs:opal');
            expect(animation).toHaveBeenCalledWith(890);
            expect(sound.mock.calls.map(([id]) => id)).toContain(2586);
        } finally {
            animation.mockRestore();
            sound.mockRestore();
        }
        await useOn('rs:barb_bolttips', 'rs:bronze_bolt');
        expect(count('rs:barbed_bolts')).toBe(10);
    });

    it('puts a grapple tip on one mithril bolt at 59, and a rope on that', async () => {
        const grapples = (id: number) => self().inventory.items.filter(item => item?.itemId === id).length;
        const lines = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        const items: [string, number, boolean?][] = [
            ['rs:mith_grapple_tip', 1],
            ['rs:mithril_bolt', 10, true],
            ['rs:rope', 1],
        ];
        try {
            trainedTo(self(), 'fletching', 58);
            give(items);
            await useOn('rs:mith_grapple_tip', 'rs:mithril_bolt');
            await time.advance(2);
            expect(count('rs:mithril_bolt')).toBe(10);
            self().interfaceState.closeAllSlots();
            trainedTo(self(), 'fletching', 99);
            await time.advance(2);
            const before = xp();
            await useOn('rs:mith_grapple_tip', 'rs:mithril_bolt');
            await time.advance(2);
            expect([grapples(9418), count('rs:mithril_bolt'), count('rs:mith_grapple_tip')]).toEqual([1, 9, 0]);
            expect(xp() - before).toBeCloseTo(11);
            await useOn('rs:rope', 'rs:mith_grapple');
            await time.advance(2);
            expect([grapples(9418), grapples(9419), count('rs:rope')]).toEqual([0, 1, 0]);
            expect(xp() - before).toBeCloseTo(11);
            expect(lines.mock.calls.map(([line]) => line)).toEqual([
                'You add a grapple tip to a mithril bolt.',
                'You attach a rope to the mithril grapple.',
            ]);
            expect(sound.mock.calls.filter(([id]) => id === 2605)).toHaveLength(2);
        } finally {
            lines.mockRestore();
            sound.mockRestore();
        }
    });
});
