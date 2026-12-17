import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * An NPC held off behind a fence lets go of a target beyond its leash, as 2004Scape's engine has it: the target is
 * checked against the NPC's spawn every tick (validateTarget), whether or not the NPC can get at it, and an NPC
 * whose target is out of range goes back to what it was doing. It used to be checked only when the NPC was in reach,
 * so a safespotted NPC chased for ever. The goblin stands with no wander radius, so its leash is two tiles beyond its
 * spawn and a tile more for melee.
 */
describe('a goblin held off behind a fence, beyond its leash', () => {
    const SEED = 14;
    const BRONZE_DAGGER = 1205;
    const FENCE = 2068;
    const FENCE_COLUMN = 3224;
    const GOBLIN_TILE = { x: FENCE_COLUMN, y: 3218 };
    // Five tiles west of the goblin's spawn: out of its leash, with the fence between
    const SAFESPOT = { x: 3219, y: 3218 };

    let scene: Scene;
    let goblin: Npc;
    let afterTheRetreat: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 10, strength: 10 },
            equipment: { main_hand: BRONZE_DAGGER },
            settings: { runEnabled: true },
        });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        for (let y = GOBLIN_TILE.y - 2; y <= GOBLIN_TILE.y + 2; y++) {
            scene.spawnObject({ id: FENCE, at: { x: FENCE_COLUMN, y }, type: 0, orientation: 0 });
        }
        const { player, time } = await scene.begin();

        const view = (await player.look(3)).entities.find(e => e.type === 'npc' && e.at.x === GOBLIN_TILE.x && e.at.y === GOBLIN_TILE.y);
        await player.click(view!.ref, 'Attack');
        await time.until({ observation: 'self.hit', maxTicks: 20 });

        await player.walkTo(SAFESPOT.x, SAFESPOT.y);
        afterTheRetreat = (await time.advance(20)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the player in the safespot, the goblin on its own side of the fence', () => {
        expect(scene.truth().player.position).toEqual({ ...SAFESPOT, level: 0 });
        const chaser = scene.truth().npcs.find(npc => npc.index === goblin.worldIndex);
        expect(chaser?.position.x).toBeGreaterThanOrEqual(FENCE_COLUMN);
    });

    it('lets go of the player: no longer chasing, no target', () => {
        expect(goblin.interaction.active).toBe(false);
        expect(combatStateOf(goblin).target).toBeNull();
    });

    it('lands no hit once the player is there', () => {
        const lastTick = scene.truth().tick;
        expect(afterTheRetreat.filter(o => o.type === 'self.hit' && o.tick > lastTick - 12)).toHaveLength(0);
    });
});
