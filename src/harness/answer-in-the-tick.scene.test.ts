import { gameId } from '@engine/config/item-keys';
import { incomingPackets } from '@engine/net/inbound-packet-handler';
import junk from '@engine/net/inbound-packets/junk.packet';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

type Tile = { x: number; y: number };

/**
 * How soon a click is answered, by the tick, as counted in recordings of OSRS (research/WORLD-RULES.md; the rows' numbers are its): the
 * tick that takes the click is 0. A person, a shopkeeper or a monster answers in the tick of the last step, scenery in the one after it.
 */
describe('a click is answered in the tick', () => {
    // The cows' field north-east of Lumbridge, without its cows: nothing stands between, and nobody strolls by
    const START = { x: 3252, y: 3284 };
    const FAR = { x: 3252, y: 3292 };
    const BESIDE = { x: 3252, y: 3291 };
    const [BRONZE_DAGGER, SHORTBOW, BRONZE_ARROW, STAB, SHOOT, CAST, EAT] = [1205, 841, 882, 386, 426, 711, 829];
    const DROP_SOUND = 2739;
    const WIND_STRIKE = `widget:${192 << 16}`;
    const TREE = 1276;
    const CANT_REACH = "I can't reach that!";
    /** Longer than any weapon's timer. */
    const AT_REST = 12;

    /** What the client sends of itself, and no click asks for: its release, a window it shut, and what the server has no use for. */
    const OF_ITSELF = [200, 176, ...junk.map(({ opcode }) => opcode)];

    /** Ticks are counted from the one that takes the click: the first to run once the server has read it. */
    interface Answer {
        /** The ticks in which the player stepped. */
        steps: number[];
        at: number;
    }

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    let placed: Npc | null = null;
    /** How many ticks the world has run, and how many it had when each click came in. */
    let ran = 0;
    const clicksCameIn: number[] = [];

    const place = async (key: string, { x, y }: Tile): Promise<string> => {
        if (placed) {
            scene.world.deregisterNpc(placed);
        }
        placed = await scene.world.spawnNpc(key, new Position(x, y, 0), 'SOUTH', 0, null, { respawn: false });
        await time.advance(AT_REST);
        return `npc:${placed.worldIndex}`;
    };

    /** The click, and then tick by tick until it is answered: what the client was told in it, or what is on its screen after it. */
    const answerTo = async (
        click: () => Promise<unknown>,
        answered: (seen: Observation[]) => boolean | Promise<boolean>,
    ): Promise<Answer> => {
        const steps: number[] = [];
        let stood = q.me().position.copy();
        await click();
        const clickedAt = ran;
        for (let tick = 0; tick < 25; tick++) {
            const { observations } = await time.advance(1);
            if (!q.me().position.equals(stood)) {
                steps.push(tick);
                stood = q.me().position.copy();
            }
            if (await answered(observations)) {
                const cameIn = clicksCameIn.find(at => at >= clickedAt);
                if (cameIn === undefined) {
                    throw new Error('Answered, and the server was never sent a click.');
                }
                const taken = cameIn - clickedAt;
                return { steps: steps.map(step => step - taken), at: tick - taken };
            }
        }
        throw new Error(`Not answered in 25 ticks, after steps in ${steps}.`);
    };
    const afterTheLastStep = ({ steps, at }: Answer): number => {
        // Off in the tick that takes the click, and a step in every tick
        expect(steps.length).toBeGreaterThan(0);
        expect(steps).toEqual(steps.map((_, tick) => tick));
        return at - steps[steps.length - 1];
    };
    const gesture =
        (id: number) =>
        (seen: Observation[]): boolean =>
            seen.some(observation => observation.type === 'self.animation' && observation.id === id);
    const said =
        (line: string) =>
        (seen: Observation[]): boolean =>
            seen.some(observation => observation.type === 'message.ReceiveChatboxMessage' && observation.message === line);
    const windowOpen = async (): Promise<boolean> => (await player.look(0)).interfaces.screen !== null;
    const somethingOpen = async (): Promise<boolean> => {
        const { screen, chatbox, dialogue } = (await player.look(0)).interfaces;
        return [screen, chatbox, dialogue].some(open => open !== null);
    };
    const clickOn = (ref: string, option: string) => () => clickInView(player, time, ref, option);
    const wield = async (...items: number[]): Promise<void> => {
        q.me().equipment.clear();
        for (const [slot, itemId] of items.entries()) {
            q.me().equipment.set(slot === 0 ? 3 : 13, { itemId, amount: slot === 0 ? 1 : 100 });
        }
        await time.advance(1);
    };
    /** Clicks the spell, then whom it is for. */
    const cast = (ref: string) => async (): Promise<void> => {
        await player.click(WIND_STRIKE);
        await clickInView(player, time, ref, 'Cast');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 19 });
        scene.placePlayer({
            at: START,
            skills: { attack: 60, strength: 1, defence: 60, hitpoints: 60, ranged: 60, magic: 60 },
        });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        for (const [opcode, packet] of incomingPackets) {
            if (!OF_ITSELF.includes(opcode)) {
                incomingPackets.set(opcode, {
                    ...packet,
                    handler: (...sent) => {
                        clicksCameIn.push(ran);
                        packet.handler(...sent);
                    },
                });
            }
        }
        scene.world.tickComplete.subscribe(() => ran++);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('WR-19: the first swing comes in the tick of the last step, and at once from beside', async () => {
        await wield(BRONZE_DAGGER);
        const goblin = await place('rs:goblin', FAR);
        await q.goTo(START);
        expect(afterTheLastStep(await answerTo(clickOn(goblin, 'Attack'), gesture(STAB)))).toBe(0);
        const another = await place('rs:goblin', FAR);
        await q.goTo(BESIDE);
        expect(await answerTo(clickOn(another, 'Attack'), gesture(STAB))).toEqual({ steps: [], at: 0 });
    }, 300_000);

    it('WR-19: so does the first shot', async () => {
        await wield(SHORTBOW, BRONZE_ARROW);
        const goblin = await place('rs:goblin', FAR);
        // Farther off than a shortbow shoots
        await q.goTo(START);
        expect(afterTheLastStep(await answerTo(clickOn(goblin, 'Attack'), gesture(SHOOT)))).toBe(0);
        const another = await place('rs:goblin', FAR);
        await q.goTo({ x: FAR.x, y: FAR.y - 4 });
        expect(await answerTo(clickOn(another, 'Attack'), gesture(SHOOT))).toEqual({ steps: [], at: 0 });
    }, 300_000);

    it('WR-19: and the first spell', async () => {
        await wield();
        q.give({ 'rs:air_rune': 10, 'rs:mind_rune': 10 });
        // Farther off than a spell carries, and in sight
        const goblin = await place('rs:goblin', { x: START.x + 12, y: START.y });
        await q.goTo(START);
        await player.openTab(6);
        await time.advance(1);
        await player.scroll(WIND_STRIKE);
        expect(afterTheLastStep(await answerTo(cast(goblin), gesture(CAST)))).toBe(0);
        const another = await place('rs:goblin', FAR);
        await q.goTo({ x: FAR.x, y: FAR.y - 4 });
        expect(await answerTo(cast(another), gesture(CAST))).toEqual({ steps: [], at: 0 });
        q.me().inventory.clear();
    }, 300_000);

    it.each([
        ['a banker', 'rs:banker', 'Bank'],
        ['a shopkeeper', 'rs:betty', 'Trade'],
    ])(
        'WR-4: %s opens the window in the tick of the last step, and at once from beside',
        async (_who, key, option) => {
            const keeper = await place(key, FAR);
            await q.goTo(START);
            expect(afterTheLastStep(await answerTo(clickOn(keeper, option), windowOpen))).toBe(0);
            await q.goTo(BESIDE);
            expect(await answerTo(clickOn(keeper, option), windowOpen)).toEqual({ steps: [], at: 0 });
            q.me().interfaceState.closeAllSlots();
        },
        300_000,
    );

    it('WR-4: a booth in the tick after it', async () => {
        await q.goTo({ x: 2946, y: 3371 });
        const booth = (await player.look(12)).entities.find(
            ({ name, options }) => name === 'Bank booth' && options.includes('Use-quickly'),
        )!;
        expect(afterTheLastStep(await answerTo(clickOn(booth.ref, 'Use-quickly'), windowOpen))).toBe(1);
        q.me().interfaceState.closeAllSlots();
    }, 180_000);

    it('WR-9: a step shuts what is open in its own tick, without a word', async () => {
        const opened: [string, () => Promise<unknown>][] = [
            ['bank', async () => clickInView(player, time, await place('rs:banker', FAR), 'Bank')],
            ['shop', async () => clickInView(player, time, await place('rs:betty', FAR), 'Trade')],
            ['talk', async () => clickInView(player, time, await place('rs:hans', FAR), 'Talk-to')],
            [
                'make-box',
                async () => {
                    q.give({ 'rs:knife': 1, 'rs:logs': 1 });
                    await q.uses('rs:knife', `item:${q.me().inventory.findIndex(gameId('rs:logs'))}`);
                },
            ],
        ];
        for (const [what, open] of opened) {
            await q.goTo(BESIDE);
            await open();
            for (let tick = 0; tick < 10 && !(await somethingOpen()); tick++) {
                await time.advance(1);
            }
            await time.advance(2);
            expect([what, await somethingOpen()]).toEqual([what, true]);
            const lines: Observation[] = [];
            const answer = await answerTo(
                () => player.walkTo(BESIDE.x, BESIDE.y - 3),
                async seen => {
                    lines.push(...seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage'));
                    return !(await somethingOpen());
                },
            );
            expect([what, answer, lines]).toEqual([what, { steps: [0], at: 0 }, []]);
        }
        q.me().inventory.clear();
    }, 300_000);

    it('WR-20: a click on another thing shuts what is open in its own tick, and the old talk never goes on', async () => {
        const LOGS_AT = { x: BESIDE.x + 4, y: BESIDE.y - 3 };
        q.give({ 'rs:bronze_axe': 1 });
        const TREE_AT = { x: BESIDE.x - 4, y: BESIDE.y - 3 };
        const shopkeeper = await scene.world.spawnNpc('rs:betty', new Position(BESIDE.x, BESIDE.y - 5, 0), 'SOUTH', 0, null, {
            respawn: false,
        });
        scene.world.globalInstance.spawnGameObject({ objectId: TREE, ...TREE_AT, level: 0, type: 10, orientation: 0 } as LandscapeObject);
        const others: [string, () => Promise<unknown>][] = [
            ['a tree', clickOn(`object:${TREE}@${TREE_AT.x},${TREE_AT.y}`, 'Chop down')],
            ['a person', clickOn(`npc:${shopkeeper.worldIndex}`, 'Trade')],
            [
                'a floor item',
                async () => {
                    const { ref } = (await player.look(12)).groundItems.find(({ id }) => id === gameId('rs:logs'))!;
                    await clickInView(player, time, ref, 'Take');
                },
            ],
        ];
        for (const [what, click] of others) {
            const hans = await place('rs:hans', FAR);
            if (what === 'a floor item') {
                scene.world.globalInstance.spawnWorldItem(gameId('rs:logs'), new Position(LOGS_AT.x, LOGS_AT.y, 0), {
                    owner: q.me(),
                    expires: 300,
                });
            }
            await q.goTo(BESIDE);
            await clickInView(player, time, hans, 'Talk-to');
            for (let tick = 0; tick < 10 && !(await somethingOpen()); tick++) {
                await time.advance(1);
            }
            await time.advance(2);
            expect([what, await somethingOpen()]).toEqual([what, true]);
            const answer = await answerTo(click, async () => !(await somethingOpen()));
            expect([what, answer]).toEqual([what, { steps: [0], at: 0 }]);
            // On the way, and for a while after: nothing of the talk comes back, but the shop asked for is a window
            for (let tick = 0; tick < 10; tick++) {
                await time.advance(1);
                const { chatbox, dialogue } = (await player.look(0)).interfaces;
                expect([what, tick, chatbox ?? dialogue]).toEqual([what, tick, null]);
            }
            expect([what, await windowOpen()]).toEqual([what, what === 'a person']);
            q.me().interfaceState.closeAllSlots();
        }
        scene.world.deregisterNpc(shopkeeper);
        q.me().inventory.clear();
    }, 600_000);

    it('WR-21: the first thing is forgotten for the second, even where the way leads past it', async () => {
        const banker = await place('rs:banker', FAR);
        for (const second of [
            () => player.walkTo(START.x + 3, START.y),
            // Past the banker, from the south to the north of him
            () => player.walkTo(FAR.x + 1, FAR.y + 1),
        ]) {
            await q.goTo(START);
            await clickInView(player, time, banker, 'Bank');
            await time.advance(2);
            await second();
            for (let tick = 0; tick < 15; tick++) {
                await time.advance(1);
                expect(await somethingOpen()).toBe(false);
            }
        }
    }, 300_000);

    it('WR-10: a drop is heard in the tick of its click, and lets the gesture run on', async () => {
        await q.goTo(START);
        q.me().inventory.clear();
        q.give({ 'rs:trout': 1, 'rs:logs': 1 });
        await answerTo(() => q.clicksItem('rs:trout', 'Eat'), gesture(EAT));
        const gestures: Observation[] = [];
        const { at } = await answerTo(
            () => q.clicksItem('rs:logs', 'Drop'),
            seen => {
                gestures.push(...seen.filter(({ type }) => type === 'self.animation'));
                return seen.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === DROP_SOUND);
            },
        );
        expect([at, gestures]).toEqual([0, []]);
    }, 180_000);

    it('WR-10: what is wielded is on, and heard, in the tick of its click', async () => {
        await wield();
        q.give({ 'rs:trout': 1, 'rs:bronze_dagger': 1 });
        await answerTo(() => q.clicksItem('rs:trout', 'Eat'), gesture(EAT));
        const { at } = await answerTo(
            () => q.clicksItem('rs:bronze_dagger', 'Wield'),
            seen => seen.some(({ type }) => type === 'message.PlaySound'),
        );
        expect([at, q.me().equipment.has(BRONZE_DAGGER)]).toEqual([0, true]);
    }, 180_000);

    // Last, for the trees that stay
    it('WR-5: "I can\'t reach that!" comes in the tick after the last step, and at once where no step can be taken', async () => {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const tree = { objectId: TREE, x: FAR.x + dx, y: FAR.y + dy, level: 0, type: 10, orientation: 0 };
                scene.world.globalInstance.spawnGameObject(tree as LandscapeObject);
            }
        }
        await q.goTo(START);
        const chop = clickOn(`object:${TREE}@${FAR.x},${FAR.y}`, 'Chop down');
        expect(afterTheLastStep(await answerTo(chop, said(CANT_REACH)))).toBe(1);
        expect(await answerTo(chop, said(CANT_REACH))).toEqual({ steps: [], at: 0 });
    }, 180_000);
});
