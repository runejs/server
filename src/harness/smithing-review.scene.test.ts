import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Smithing as the review's checklist has it (plans review/smithing.md), through the client: the furnace's screen 311,
 * a bar every five ticks with the furnace animation, its sound and the two messages, iron failing half the time,
 * the refusals; the anvil's screen 312 with this bar's products in the cache's own containers, the hammer and the
 * anvil's sound, the first item three ticks after the choice and one every five after.
 */
describe('smithing, as the review has it', () => {
    const FURNACE = 11666;
    const FURNACE_AT = { x: 3226, y: 3256 };
    const BY_FURNACE = { x: 3227, y: 3254 };
    const ANVIL = 2783;
    const ANVIL_AT = { x: 3222, y: 3220 };
    const BY_ANVIL = { x: 3222, y: 3218 };
    const SMELTING = 311;
    const ANVIL_SCREEN = 312;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === gameId(key))
            .reduce((sum, item) => sum + item!.amount, 0);
    const xp = () => self().skills.get(Skill.SMITHING).exp;

    /** What the server sent, by the tick it sent it. */
    let sounds: { tick: number; id: number; delay?: number }[] = [];
    let animations: { tick: number; id: number; delay: number }[] = [];
    let messages: { tick: number; text: string }[] = [];
    let models: { childId: number; itemId: number }[] = [];
    let configs: [number, number][] = [];
    const record = () => {
        const actor = self();
        const updateClientConfig = actor.outgoingPackets.updateClientConfig.bind(actor.outgoingPackets);
        actor.outgoingPackets.updateClientConfig = (configId: number, value: number) => {
            configs.push([configId, value]);
            updateClientConfig(configId, value);
        };
        const playSound = actor.outgoingPackets.playSound.bind(actor.outgoingPackets);
        actor.outgoingPackets.playSound = (id: number, plays?: number, delay?: number) => {
            sounds.push({ tick: time.tick, id, delay });
            playSound(id, plays, delay);
        };
        const chatboxMessage = actor.outgoingPackets.chatboxMessage.bind(actor.outgoingPackets);
        actor.outgoingPackets.chatboxMessage = (text: string) => {
            messages.push({ tick: time.tick, text });
            chatboxMessage(text);
        };
        const setItemOnWidget = actor.outgoingPackets.setItemOnWidget.bind(actor.outgoingPackets);
        actor.outgoingPackets.setItemOnWidget = (widgetId: number, childId: number, itemId: number, zoom: number) => {
            if (widgetId === SMELTING) {
                models.push({ childId, itemId });
            }
            setItemOnWidget(widgetId, childId, itemId, zoom);
        };
        const playAnimation = actor.playAnimation.bind(actor);
        actor.playAnimation = animation => {
            const { id, delay } = typeof animation === 'number' ? { id: animation, delay: 0 } : (animation ?? { id: -1, delay: 0 });
            animations.push({ tick: time.tick, id, delay: delay ?? 0 });
            playAnimation(animation);
        };
    };
    const forget = () => {
        sounds = [];
        animations = [];
        messages = [];
        models = [];
        configs = [];
    };

    const give = (level: number, ...keys: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        for (const key of keys) {
            self().giveItem(gameId(key));
        }
        // At the start of the level, so nothing made here levels up (a level's box has a batch wait)
        const exp = self().skills.getExpForLevel(level);
        self().skills.setExp(Skill.SMITHING, exp);
        self().skills.setLevel(Skill.SMITHING, level);
        self().outgoingPackets.updateSkill(Skill.SMITHING, level, exp);
    };

    /** Runs until `done`, gathering the client's observations. */
    const runUntil = async (done: () => boolean | Promise<boolean>, maxTicks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < maxTicks && !(await done()); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return seen;
    };

    const screen = async (area: 'screen' | 'chatbox') => (await player.interfaces()).widgets[area] ?? [];
    const child = (widgets: WidgetView[], widgetId: number, childId: number) =>
        widgets.find(widget => widget.id === ((widgetId << 16) | childId));
    const chatboxText = async () =>
        (await screen('chatbox'))
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text)
            .join(' ');

    const openSmelting = async () => {
        await player.click(`object:${FURNACE}@${FURNACE_AT.x},${FURNACE_AT.y}`, 'Smelt');
        await runUntil(async () => (await player.look(0)).interfaces.chatbox === SMELTING, 15);
        expect((await player.look(0)).interfaces.chatbox).toBe(SMELTING);
    };

    const useOre = async (key: string) => {
        await player.openTab(3);
        await time.advance(1);
        forget();
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const ref = `object:${FURNACE}@${FURNACE_AT.x},${FURNACE_AT.y}`;
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };

    const useOnAnvil = async (key: string) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const ref = `object:${ANVIL}@${ANVIL_AT.x},${ANVIL_AT.y}`;
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 107 });
        scene.spawnObject({ id: ANVIL, at: ANVIL_AT });
        scene.placePlayer({ at: BY_FURNACE, skills: { smithing: 1 } });
        ({ player, time } = await scene.begin());
        record();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    describe('at the furnace', () => {
        beforeAll(async () => {
            self().teleport(new Position(BY_FURNACE.x, BY_FURNACE.y, 0));
            await time.advance(3);
        });

        it("smelts bronze on screen 311: the ores in with 899, the furnace's sound and a message, the bar four ticks later, the next the tick after", async () => {
            give(1, 'rs:copper_ore', 'rs:tin_ore', 'rs:copper_ore', 'rs:tin_ore');
            forget();
            await openSmelting();
            // Every bar's model, bronze's too
            expect(models.map(model => model.itemId)).toContain(gameId('rs:bronze_bar'));

            const before = xp();
            forget();
            // Bronze's "Smelt 5", with ore for two
            await player.click(`widget:${(SMELTING << 16) | 15}`);
            const seen = await runUntil(() => held('rs:bronze_bar') === 2, 20);
            await time.advance(6);

            expect(held('rs:bronze_bar')).toBe(2);
            expect(xp() - before).toBeCloseTo(12.4);
            const start = messages[0].tick;
            expect(messages.map(({ tick, text }) => [tick - start, text])).toEqual([
                [0, 'You smelt the copper and tin together in the furnace.'],
                [4, 'You retrieve a bar of bronze.'],
                [5, 'You smelt the copper and tin together in the furnace.'],
                [9, 'You retrieve a bar of bronze.'],
            ]);
            expect(sounds.map(({ tick, id }) => [tick - start, id])).toEqual([
                [0, 2725],
                [5, 2725],
            ]);
            expect(animations.filter(each => each.id === 899).map(({ tick }) => tick - start)).toEqual([0, 4, 5, 9]);
            // The client heard the messages and showed the animation
            const chat = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
            expect(chat).toEqual(
                expect.arrayContaining(['You smelt the copper and tin together in the furnace.', 'You retrieve a bar of bronze.']),
            );
            expect(seen.some(o => o.type === 'self.animation' && o.id === 899)).toBe(true);
        });

        it('fails iron half the time: the ore used, no bar, no experience', async () => {
            give(15, ...Array.from({ length: 8 }, () => 'rs:iron_ore'));
            await openSmelting();
            const before = xp();
            forget();
            // Iron's "Smelt 10"
            await player.click(`widget:${(SMELTING << 16) | 22}`);
            await runUntil(() => held('rs:iron_ore') === 0 && messages.length >= 16, 60);

            const failed = messages.filter(each => each.text === 'The ore is too impure and you fail to refine it.').length;
            const smelted = messages.filter(each => each.text === 'You retrieve a bar of iron.').length;
            expect(failed + smelted).toBe(8);
            expect(failed).toBeGreaterThan(0);
            expect(smelted).toBeGreaterThan(0);
            expect(held('rs:iron_bar')).toBe(smelted);
            expect(xp() - before).toBeCloseTo(12.5 * smelted);
        });

        it('names the ores a steel bar needs in a mesbox', async () => {
            give(30, 'rs:iron_ore', 'rs:coal');
            await openSmelting();
            // Steel's "Smelt 1"
            await player.click(`widget:${(SMELTING << 16) | 32}`);
            await time.advance(2);
            expect(await chatboxText()).toContain('You need at least 1 Iron ore and 2 Coal to smelt a steel bar.');
            expect(held('rs:iron_ore')).toBe(1);
        });

        it('smelts one bar of an ore used on it, perfect gold with it', async () => {
            give(1, 'rs:copper_ore', 'rs:copper_ore', 'rs:tin_ore', 'rs:tin_ore');
            await useOre('rs:tin_ore');
            await time.advance(12);
            expect([held('rs:bronze_bar'), held('rs:copper_ore'), held('rs:tin_ore')]).toEqual([1, 1, 1]);
            expect(messages.map(({ text }) => text)).toEqual([
                'You smelt the copper and tin together in the furnace.',
                'You retrieve a bar of bronze.',
            ]);

            give(40, 'rs:perfect_gold_ore');
            await useOre('rs:perfect_gold_ore');
            await runUntil(() => held('rs:perfect_gold_bar') === 1, 12);
            expect(held('rs:perfect_gold_bar')).toBe(1);
        });

        it("smelts blurite, by its screen and by the ore used on it, for nobody before The Knight's Sword and for whoever has done it", async () => {
            const byTheScreen = async () => {
                await openSmelting();
                // Blurite's "Smelt 1"
                await player.click(`widget:${(SMELTING << 16) | 20}`);
            };
            const ways = [byTheScreen, () => useOre('rs:blurite_ore')];
            for (const smelts of ways) {
                give(8, 'rs:blurite_ore');
                await smelts();
                await time.advance(5);
                expect(await chatboxText()).toContain("You need to complete The Knight's Sword to smelt blurite bars.");
                expect([held('rs:blurite_ore'), held('rs:blurite_bar')]).toEqual([1, 0]);
            }

            // Without its reward, whose new levels would be told over the furnace
            Object.assign(self().getQuest('rs:the_knights_sword'), { progress: 'complete', complete: true });
            for (const smelts of ways) {
                give(8, 'rs:blurite_ore');
                await time.advance(1);
                const before = xp();
                await smelts();
                await runUntil(() => held('rs:blurite_bar') === 1, 12);
                expect([held('rs:blurite_ore'), held('rs:blurite_bar')]).toEqual([0, 1]);
                expect(xp() - before).toBeCloseTo(8);
            }
        });

        it('casts cannonballs: a steel bar on the furnace with an ammo mould, four steps, four balls and 25.6 experience', async () => {
            Object.assign(self().getQuest('rs:dwarf_cannon'), { progress: 'complete', complete: true });
            give(35, 'rs:ammo_mould', 'rs:steel_bar');
            await player.openTab(3);
            await time.advance(1);
            const before = xp();
            forget();
            await player.click(`item:${self().inventory.findIndex(gameId('rs:steel_bar'))}`, 'Use');
            await time.advance(1);
            const ref = `object:${FURNACE}@${FURNACE_AT.x},${FURNACE_AT.y}`;
            const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(ref, row.option);
            await runUntil(() => held('rs:cannonball') === 4, 20);
            await time.advance(2);

            expect(held('rs:cannonball')).toBe(4);
            expect(held('rs:steel_bar')).toBe(0);
            expect(xp() - before).toBeCloseTo(25.6);
            const start = messages[0].tick;
            expect(messages.map(({ tick, text }) => [tick - start, text])).toEqual([
                [0, 'You heat the steel bar into a liquid state.'],
                [5, 'You pour the molten metal into your cannonball mould.'],
                [6, 'The molten metal cools slowly to form 4 cannonballs.'],
                [9, 'You remove the cannonballs from the mould.'],
            ]);
            expect(animations.map(({ tick, id }) => [tick - start, id])).toEqual([
                [0, 899],
                [5, 827],
                [9, 827],
            ]);
            expect(sounds.map(({ tick, id }) => [tick - start, id])).toEqual([[0, 2725]]);
        });

        it('refuses gold below 40 in a mesbox', async () => {
            give(39, 'rs:gold_ore');
            await openSmelting();
            await player.click(`widget:${(SMELTING << 16) | 36}`);
            await time.advance(2);
            expect(await chatboxText()).toContain('You need a Smithing level of 40 to smelt a gold bar.');
        });
    });

    describe('at the anvil', () => {
        let anvil: WidgetView[];

        beforeAll(async () => {
            give(30, 'rs:hammer', 'rs:iron_bar', 'rs:iron_bar', 'rs:iron_bar');
            self().teleport(new Position(BY_ANVIL.x, BY_ANVIL.y, 0));
            await time.advance(3);
            forget();
            await useOnAnvil('rs:iron_bar');
            await runUntil(async () => (await player.look(0)).interfaces.screen === ANVIL_SCREEN, 15);
            anvil = await screen('screen');
        });

        const items = (childId: number) =>
            (child(anvil, ANVIL_SCREEN, childId)?.items ?? []).map(item => [item.slot, item.id, item.amount] as [number, number, number]);

        it("opens screen 312 with iron's products in the cache's containers, no placeholders", () => {
            expect(items(146)[0]).toEqual([0, gameId('rs:iron_dagger'), 1]);
            expect(items(147).map(([, id]) => id)).toEqual([
                gameId('rs:iron_axe'),
                gameId('rs:iron_mace'),
                gameId('rs:iron_warhammer'),
                gameId('rs:iron_battleaxe'),
            ]);
            expect(items(149)[4]).toEqual([4, gameId('rs:iron_nails'), 15]);
            expect(items(150)).toEqual([
                [0, gameId('rs:iron_dart_tip'), 10],
                [1, gameId('rs:iron_arrowtips'), 15],
                [2, gameId('rs:iron_knife'), 5],
            ]);
            expect(items(151)).toEqual([
                [0, gameId('rs:iron_bolts_unf'), 10],
                [1, gameId('rs:iron_limbs'), 1],
            ]);
            expect(items(170)).toEqual([[0, gameId('rs:oil_lantern_frame'), 1]]);
            expect(items(166)).toEqual([]);
            expect(items(180)).toEqual([]);
            for (const widget of anvil) {
                for (const item of widget.items ?? []) {
                    expect(item.id).toBeGreaterThan(0);
                }
            }
        });

        it('hides what iron does not make: wire, studs, the grapple tip, and claws before Death Plateau', () => {
            const hidden = (layer: number) => child(anvil, ANVIL_SCREEN, layer)?.hidden ?? !child(anvil, ANVIL_SCREEN, layer)?.visible;
            expect(hidden(124)).toBe(true);
            expect(hidden(161)).toBe(true);
            expect(hidden(167)).toBe(true);
            expect(hidden(179)).toBe(true);
            expect(hidden(168)).toBe(false);
        });

        it('tells the label scripts the bars held and the level shifted for iron (30 - 14)', () => {
            expect(configs).toEqual(
                expect.arrayContaining([
                    [210, 3],
                    [211, 16],
                    [261, 0],
                ]),
            );
        });

        it('hammers arrowtips: 898 and the anvil sound on the choice, the first fifteen three ticks later, one every five, until the bars run out', async () => {
            const box = child(anvil, ANVIL_SCREEN, 150)!;
            const before = xp();
            forget();
            // The arrowtips, the fifth column's second slot: 32-pixel cells 22 apart
            await player.menuPick(box.x + 16, box.y + 54 + 16, 'Make 5 sets');
            const seen = await runUntil(() => held('rs:iron_arrowtips') === 45 && messages.length >= 3, 30);
            await time.advance(6);

            expect(held('rs:iron_arrowtips')).toBe(45);
            expect(held('rs:iron_bar')).toBe(0);
            expect(xp() - before).toBeCloseTo(75);
            const start = animations[0].tick;
            expect(animations.map(({ tick, id, delay }) => [tick - start, id, delay])).toEqual([
                [0, 898, 0],
                [3, 898, 15],
                [8, 898, 15],
            ]);
            // The blows with the hammer: as late as the movement
            expect(sounds.map(({ tick, id, delay }) => [tick - start, id, delay])).toEqual([
                [0, 2721, 0],
                [3, 2721, 15],
                [8, 2721, 15],
            ]);
            expect(messages.map(({ tick, text }) => [tick - start, text])).toEqual([
                [3, 'You hammer the iron and make fifteen arrow heads.'],
                [8, 'You hammer the iron and make fifteen arrow heads.'],
                [13, 'You hammer the iron and make fifteen arrow heads.'],
            ]);
            expect(seen.some(o => o.type === 'self.animation' && o.id === 898)).toBe(true);
            expect((await player.look(0)).interfaces.screen).not.toBe(ANVIL_SCREEN);
            expect(await chatboxText()).toContain("You don't have enough iron bars to make any more.");
        });

        it('tells of a level gained at the first piece only after the last', async () => {
            self().interfaceState.closeAllSlots();
            give(30, 'rs:hammer', 'rs:iron_bar', 'rs:iron_bar', 'rs:iron_bar');
            self().skills.setExp(Skill.SMITHING, self().skills.getExpForLevel(31) - 1);
            await useOnAnvil('rs:iron_bar');
            await runUntil(async () => (await player.look(0)).interfaces.screen === ANVIL_SCREEN, 15);
            forget();
            const box = child(anvil, ANVIL_SCREEN, 150)!;
            await player.menuPick(box.x + 16, box.y + 54 + 16, 'Make 5 sets');
            await runUntil(() => held('rs:iron_arrowtips') === 45, 30);
            const congratulated = () => messages.some(({ text }) => text.startsWith('Congratulations'));
            expect([held('rs:iron_arrowtips'), self().skills.getLevel(Skill.SMITHING), congratulated()]).toEqual([45, 31, false]);
            // The box of the bars run out stands in its way first
            await time.advance(2);
            self().interfaceState.closeAllSlots();
            await time.advance(3);
            expect(congratulated()).toBe(true);
            self().interfaceState.closeAllSlots();
        });

        it('refuses a bar above the level in a mesbox', async () => {
            give(29, 'rs:hammer', 'rs:steel_bar');
            await useOnAnvil('rs:steel_bar');
            await runUntil(async () => (await chatboxText()).includes('You need a Smithing level of at least 30 to work steel bars.'), 10);
            expect(await chatboxText()).toContain('You need a Smithing level of at least 30 to work steel bars.');
        });
    });
});
