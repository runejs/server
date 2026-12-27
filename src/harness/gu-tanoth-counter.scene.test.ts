import type { Npc } from '@engine/world/actor/npc';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { Scene } from './scene';
import { trainedTo } from './util/trained-to';
import { Walker } from './util/walker/walker';

/** Rock cakes from the food counter in Gu'Tanoth's market, and the ogre who sells there: Lost City 377's ogre_trader.rs2, where the 435's map has the two. */
describe("Gu'Tanoth's food counter", () => {
    const PLAY = 240_000;
    const COUNTER = { x: 2513, y: 3036 };
    const EMPTY_COUNTER = 2792;
    const CAKE = 'rs:rock_cake';
    let scene: Scene;
    let walker: Walker;
    let trader: Npc;

    const counterShows = () =>
        walker.me.instance.getTileModifications(new Position(COUNTER.x, COUNTER.y)).mods.spawnedObjects.map(({ objectId }) => objectId);
    const standAt = async (x: number, y: number) => {
        walker.me.teleport(new Position(x, y));
        await walker.step(4);
        walker.chat.splice(0);
    };
    /** The trader where he is put, and staying there. */
    const traderAt = async (x: number, y: number) => {
        trader.haltRandomMovement();
        trader.walkingQueue.clear();
        trader.teleport(new Position(x, y));
        await walker.step(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 875, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: COUNTER.x, y: COUNTER.y + 1 }, skills: { thieving: 15, hitpoints: 99, defence: 99 } });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
        await walker.step(2);
        trader = scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:ogre_trader:875')!;
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has its trader behind it', () => {
        const { x, y } = trader.initialPosition;
        expect([x, y]).toEqual([2513, 3034]);
    });

    it(
        'gives a rock cake while he is away, and stands empty eleven ticks',
        async () => {
            await traderAt(2520, 3030);
            const { exp } = walker.me.skills.get(Skill.THIEVING);
            await walker.use('Counter', 'Steal-from', { near: COUNTER, quiet: 2 });
            expect(walker.chat.splice(0)).toContain('You cautiously grab a cake from the stall.');
            expect(walker.count(CAKE)).toBe(1);
            expect(walker.me.skills.get(Skill.THIEVING).exp - exp).toBe(6.5);
            expect(counterShows()).toEqual([EMPTY_COUNTER]);
            await walker.step(12);
            expect(counterShows()).toEqual([]);
        },
        PLAY,
    );

    it(
        'gives none to whoever is no thief',
        async () => {
            trainedTo(walker.me, Skill.THIEVING, 14);
            const said = await walker.use('Counter', 'Steal-from', { near: COUNTER });
            trainedTo(walker.me, Skill.THIEVING, 15);
            expect(said.join(' ')).toContain('You need a Thieving level of 15 to steal from this stall.');
            expect(walker.count(CAKE)).toBe(1);
        },
        PLAY,
    );

    it(
        'has him go for a thief he can walk to',
        async () => {
            await standAt(COUNTER.x - 1, COUNTER.y);
            await traderAt(2512, 3034);
            const said = await walker.use('Counter', 'Steal-from', { near: COUNTER, quiet: 6 });
            expect(said).toEqual(['Ogre trader Grr! Get your hands off those cakes!']);
            expect(walker.count(CAKE)).toBe(1);
            expect(combatStateOf(trader).target).toBe(walker.me);
        },
        PLAY,
    );
});
