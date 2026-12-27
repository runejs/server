import type { Npc } from '@engine/world/actor/npc';
import type { Position } from '@engine/world/position';
import { Scene } from './scene';

/**
 * Walking under a big NPC. Melee never reaches from inside the target (rsmod's `reached`, shape -2, is exclusive), so
 * an NPC whose footprint covers its target's tile steps off first: one tile in a random cardinal direction, again
 * while it still covers it (2004Scape's `Npc.pathToTarget` with rsmod's `find_naive_path`, `cardinal_destination`).
 * Only then does it swing, from beside, and not in the tick of that step: in OSRS's recordings 42 of 43 such first blows
 * come later, 34 of them on the next tick. A player stands still under a hill giant, which turns on them.
 */
describe('a player standing under a hill giant', () => {
    /** The giant's south-west tile; it stands on this and the three north and east of it. */
    const GIANT = { x: 3222, y: 3221 };
    /** Under its north-east tile. */
    const UNDER = { x: 3223, y: 3222 };

    const covers = (npc: Npc, x: number, y: number): boolean =>
        x >= npc.position.x && x < npc.position.x + npc.size && y >= npc.position.y && y < npc.position.y + npc.size;

    let begun: Position;
    const trail: Array<{ tick: number; giant: string; over: boolean; beside: boolean; swing: boolean }> = [];

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 92 });
        try {
            scene.placePlayer({ at: UNDER, skills: { hitpoints: 60, defence: 1 }, settings: { autoRetaliateEnabled: false } });
            const giant = await scene.spawnNpc('rs:hill_giant', GIANT);
            const { time } = await scene.begin();
            // The world has run already as it begins, and the giant may have stepped
            begun = giant.position.clone();
            for (let tick = 0; tick < 30 && !trail.some(entry => entry.swing); tick++) {
                const seen = (await time.advance(1)).observations;
                const { x, y } = giant.position;
                // Beside: sharing a side with the player's tile, not covering it
                const gapX = Math.max(UNDER.x - (x + giant.size - 1), 0, x - UNDER.x);
                const gapY = Math.max(UNDER.y - (y + giant.size - 1), 0, y - UNDER.y);
                trail.push({
                    tick: time.tick,
                    giant: `${x},${y}`,
                    over: covers(giant, UNDER.x, UNDER.y),
                    beside: gapX + gapY === 1,
                    swing: seen.some(o => o.type === 'self.hit'),
                });
            }
        } finally {
            await scene.destroy();
        }
    }, 180_000);

    it('steps off the player before it swings', () => {
        const swing = trail.findIndex(entry => entry.swing);
        expect(swing).toBeGreaterThan(-1);
        expect(trail.slice(0, swing + 1).some(entry => entry.giant !== `${GIANT.x},${GIANT.y}`)).toBe(true);
    });

    it('never swings from on top of the player, only from beside', () => {
        for (const entry of trail.filter(e => e.swing)) {
            expect(entry.over).toBe(false);
            expect(entry.beside).toBe(true);
        }
    });

    it('swings the tick after it has stepped off, not with the step', () => {
        const swing = trail.findIndex(entry => entry.swing);
        expect(swing - trail.findIndex(entry => entry.beside)).toBe(1);
    });

    it('steps off one tile at a time, straight, never diagonally', () => {
        let previous = `${begun.x},${begun.y}`;
        for (const entry of trail) {
            const [px, py] = previous.split(',').map(Number);
            const [x, y] = entry.giant.split(',').map(Number);
            if (entry.over || (px !== x && py !== y)) {
                // A move while it still covered the player, or any diagonal one, must have been a single straight step
                expect(Math.abs(x - px) + Math.abs(y - py)).toBeLessThanOrEqual(1);
            }
            previous = entry.giant;
        }
    });
});
