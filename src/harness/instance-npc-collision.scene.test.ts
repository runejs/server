import type { Npc } from '@engine/world/actor/npc';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * An NPC in an instance walks on that instance's map: a fence put up only there stops it as it stops the player.
 * NPCs used to check their steps against the world's map whatever instance they were in, so a goblin in a private
 * instance walked through the instance's fence to the player behind it.
 */
describe('a goblin in an instance, held off by a fence only that instance has', () => {
    const BRONZE_DAGGER = 1205;
    const FENCE = 2068;
    const FENCE_COLUMN = 3224;
    const BEHIND_THE_FENCE = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: FENCE_COLUMN, y: 3218 };

    let scene: Scene;
    let goblin: Npc;
    let afterTheRetreat: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 49 });
        scene.placePlayer({
            at: { ...BEHIND_THE_FENCE, level: 0 },
            skills: { attack: 10, strength: 10, hitpoints: 30 },
            equipment: { main_hand: BRONZE_DAGGER },
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        const self = scene.world.findPlayer(scene.username)!;

        const instance = new WorldInstance('harness-fenced');
        self.instance = instance;
        for (let y = GOBLIN_TILE.y - 2; y <= GOBLIN_TILE.y + 2; y++) {
            instance.spawnGameObject({ objectId: FENCE, x: FENCE_COLUMN, y, level: 0, type: 0, orientation: 0 } as never);
        }
        goblin = await scene.world.spawnNpc('rs:goblin', new Position(GOBLIN_TILE.x, GOBLIN_TILE.y, 0), 'WEST', 0, instance);
        await time.advance(3);

        const view = (await player.look(4)).entities.find(e => e.type === 'npc' && e.at.x === GOBLIN_TILE.x && e.at.y === GOBLIN_TILE.y);
        await player.click(view!.ref, 'Attack');
        await time.until({ observation: 'self.hit', maxTicks: 20 });

        await player.walkTo(BEHIND_THE_FENCE.x, BEHIND_THE_FENCE.y);
        afterTheRetreat = (await time.advance(16)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('went round the fence to land the first hit, and ran back behind it', () => {
        expect(scene.truth().player.position).toEqual({ ...BEHIND_THE_FENCE, level: 0 });
    });

    it('leaves the goblin on its own side of the fence', () => {
        expect(goblin.position.x).toBeGreaterThanOrEqual(FENCE_COLUMN);
    });

    it('is not hit again once behind the fence', () => {
        const lastTick = scene.truth().tick;
        expect(afterTheRetreat.filter(o => o.type === 'self.hit' && o.tick > lastTick - 8)).toHaveLength(0);
    });
});
