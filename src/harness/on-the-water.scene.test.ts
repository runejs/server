import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Those who live on the water (`move_restrict`): a duck keeps to it, as 67 recordings have ducks on 1,501 tiles of water and none of land; Mort
 * Myre's ghasts cross from it to land and back. Neither took a step before: they are put down on the water, which was closed to everybody.
 */
const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const isWater = (scene: Scene, { x, y, level }: Position): boolean => scene.world.chunkManager.getTile(new Position(x, y, level)).blocked;

describe('a duck in the river Lum', () => {
    const BANK = { x: 3242, y: 3244 };
    /** The water's edge at the eastern bank, which nothing in the river shuts off, and further out. */
    const EDGE = { x: 3239, y: 3244 };
    const OUT = { x: 3237, y: 3244 };
    const RADIUS = 5;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const attack = async (duck: Npc): Promise<void> => {
        const seen = (await player.look(12)).entities.find(
            ({ type, name, at }) => type === 'npc' && name === 'Duck' && at.x === duck.position.x && at.y === duck.position.y,
        );
        await clickInView(player, time, seen!.ref, 'Attack');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 51 });
        scene.placePlayer({
            at: BANK,
            skills: { ranged: 1, hitpoints: 40 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 100 } },
        });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('swims about, and never comes ashore', async () => {
        const duck = await scene.world.spawnNpc('rs:duck', new Position(OUT.x, OUT.y, 0), 'SOUTH', RADIUS);
        const tiles = new Set<string>();
        const ashore: string[] = [];
        for (let tick = 0; tick < 300; tick++) {
            await time.advance(1);
            tiles.add(duck.position.key);
            if (!isWater(scene, duck.position)) {
                ashore.push(duck.position.key);
            }
        }
        expect(tiles.size).toBeGreaterThan(10);
        expect(ashore).toEqual([]);
        duck.kill(false);
        await time.advance(2);
    }, 300_000);

    it('comes for whoever shoots at it as far as the bank, strikes them there, and dies on the water', async () => {
        const duck = await scene.world.spawnNpc('rs:duck', new Position(OUT.x, OUT.y, 0), 'SOUTH', 0);
        duck.skills.setLevel('hitpoints', 60);
        duck.skills.setHitpoints(60);
        await player.walkTo(EDGE.x + 1, EDGE.y);
        await time.advance(5);
        expect(self().position).toMatchObject({ x: EDGE.x + 1, y: EDGE.y });
        await attack(duck);
        const seen: Observation[] = [];
        const ashore: string[] = [];
        for (let tick = 0; tick < 40; tick++) {
            seen.push(...(await time.advance(1)).observations);
            if (!isWater(scene, duck.position)) {
                ashore.push(duck.position.key);
            }
        }
        expect(ashore).toEqual([]);
        expect(duck.position).toMatchObject(EDGE);
        expect(seen.filter(({ type }) => type === 'npc.hit').length).toBeGreaterThan(0);
        expect(seen.filter(({ type }) => type === 'self.hit').length).toBeGreaterThan(0);

        duck.skills.setHitpoints(1);
        self().skills.setLevel('ranged', 99);
        for (let tick = 0; tick < 40 && duck.inWorld; tick++) {
            await time.advance(1);
        }
        expect(duck.inWorld).toBe(false);
    }, 300_000);
});

describe('a ghast in Mort Myre', () => {
    const SPAWN = { x: 3458, y: 3411 };

    it('floats over water and land alike', async () => {
        const scene = await Scene.create({ seed: 52 });
        try {
            scene.placePlayer({ at: { x: 3462, y: 3405 }, skills: { hitpoints: 99 } });
            const { time } = await scene.begin();
            const ghast = await scene.world.spawnNpc('rs:ghast', new Position(SPAWN.x, SPAWN.y, 0), 'SOUTH', 5);
            let crossings = 0;
            let wasWater = isWater(scene, ghast.position);
            for (let tick = 0; tick < 600; tick++) {
                await time.advance(1);
                const isNow = isWater(scene, ghast.position);
                crossings += isNow === wasWater ? 0 : 1;
                wasWater = isNow;
            }
            expect(crossings).toBeGreaterThan(1);
        } finally {
            await scene.destroy();
        }
    }, 400_000);
});
