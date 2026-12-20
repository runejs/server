import type { Npc } from '@engine/world/actor/npc';
import { Scene } from './scene';

/**
 * Corner trapping. An NPC chases with the naive step: diagonal, else along x, else along y, each only where its
 * whole leading edge can go and, for a diagonal, both straight steps as well (rsmod's find_naive_path and
 * can_travel, as 2004Scape steps them). So a big NPC in the inner corner of an L of walls, its target out beyond the
 * corner, has no step at all and stays caught; and a one-tile NPC whose diagonal crosses a corner's walls takes the
 * straight step along x instead.
 */

const SHORTBOW = 841;
const BRONZE_ARROW = 882;
/** A railing: a wall on the tile edge that arrows cross. */
const RAILING = 14;

describe('a hill giant caught in a corner', () => {
    /** The corner: railings along the south edge of row CORNER.y and the west edge of column CORNER.x. */
    const CORNER = { x: 3222, y: 3222 };
    /** The giant (2x2) fills the corner's first two rows and columns. */
    const GIANT = { x: CORNER.x, y: CORNER.y };
    /** Out beyond the corner, to the south-west, where the camera shows the giant. */
    const PLAYER = { x: CORNER.x - 3, y: CORNER.y - 3 };

    let moved = false;
    let hitsOnPlayer = 0;
    let hitsOnGiant = 0;

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 93 });
        try {
            scene.placePlayer({
                at: PLAYER,
                skills: { ranged: 40, hitpoints: 60 },
                equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 100 } },
                settings: { autoRetaliateEnabled: false },
            });
            for (let i = 0; i <= 3; i++) {
                // South edge of the corner row, eastward; west edge of the corner column, northward
                scene.spawnObject({ id: RAILING, at: { x: CORNER.x + i, y: CORNER.y }, type: 0, orientation: 3 });
                scene.spawnObject({ id: RAILING, at: { x: CORNER.x, y: CORNER.y + i }, type: 0, orientation: 0 });
            }
            const giant: Npc = await scene.spawnNpc('rs:hill_giant', GIANT);
            const { player, time } = await scene.begin();
            await time.advance(2);
            const ref = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.index === giant.worldIndex)!.ref;
            await player.click(ref, 'Attack');
            for (let tick = 0; tick < 30; tick++) {
                const seen = (await time.advance(1)).observations;
                moved ||= giant.position.x !== GIANT.x || giant.position.y !== GIANT.y;
                hitsOnPlayer += seen.filter(o => o.type === 'self.hit').length;
                hitsOnGiant += seen.filter(o => o.type === 'npc.hit' && (o as { index?: number }).index === giant.worldIndex).length;
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('is shot over the railings', () => {
        expect(hitsOnGiant).toBeGreaterThan(0);
    });

    it('never moves: the diagonal, the step west and the step south are all walled', () => {
        expect(moved).toBe(false);
    });

    it('never reaches the player', () => {
        expect(hitsOnPlayer).toBe(0);
    });
});

describe('a guard whose diagonal step crosses a corner', () => {
    /** The guard, and the player two tiles north-east of it. */
    const GUARD = { x: 3222, y: 3221 };
    const PLAYER = { x: GUARD.x + 2, y: GUARD.y + 2 };

    let firstStep: { x: number; y: number } | null = null;

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 94 });
        try {
            scene.placePlayer({
                at: PLAYER,
                skills: { ranged: 40, hitpoints: 60 },
                equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 100 } },
                settings: { autoRetaliateEnabled: false },
            });
            // The corner the diagonal crosses: the tile north of the guard walled on its east edge, the tile east of
            // it on its north edge. Both straight steps are open; the diagonal between them is not
            scene.spawnObject({ id: RAILING, at: { x: GUARD.x, y: GUARD.y + 1 }, type: 0, orientation: 2 });
            scene.spawnObject({ id: RAILING, at: { x: GUARD.x + 1, y: GUARD.y }, type: 0, orientation: 1 });
            const guard: Npc = await scene.spawnNpc('rs:guard', GUARD);
            const { player, time } = await scene.begin();
            await time.advance(2);
            const ref = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.index === guard.worldIndex)!.ref;
            await player.click(ref, 'Attack');
            for (let tick = 0; tick < 12 && firstStep === null; tick++) {
                await time.advance(1);
                if (guard.position.x !== GUARD.x || guard.position.y !== GUARD.y) {
                    firstStep = { x: guard.position.x - GUARD.x, y: guard.position.y - GUARD.y };
                }
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('takes the straight step along x, not the diagonal across the corner', () => {
        expect(firstStep).toEqual({ x: 1, y: 0 });
    });
});
