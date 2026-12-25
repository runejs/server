import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Melee timing and reach as research captured them in live play (research/MOVEMENT.md section 7):
 * - a player's hitsplat on an NPC shows one tick after their swing;
 * - an idle NPC struck first swings back half its attack rate after its first hitsplat, rounded down: two ticks for
 *   a goblin, which attacks every four (goblin 14 of 14 recorded, monk 20 of 20, guard 9 of 10, banshee 9 of 10);
 * - melee reaches only from a tile beside the target's footprint, never from a corner of it, whatever its size
 *   (1,869 swings against 3 for size 1, 744 against 0 for size 2).
 */
const AT = { x: 3222, y: 3218 };
const PUNCH = 422;
const GOBLIN_HIT = 472;

const of = (seen: Observation[], type: string) => seen.filter(o => o.type === type);

describe('a goblin struck first', () => {
    let scene: Scene;
    let seen: Observation[];
    let goblinIndex: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 251 });
        // Weak enough that the goblin lives through the turns watched
        scene.placePlayer({ at: AT, skills: { attack: 1, strength: 1, defence: 1, hitpoints: 99 } });
        goblinIndex = (await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })).worldIndex;
        const { player, time } = await scene.begin();
        const goblin = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(goblin.ref, 'Attack');
        seen = (await time.advance(12)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("shows the player's hitsplat one tick after their swing", () => {
        const swing = of(seen, 'self.animation').find(o => o.id === PUNCH)!.tick;
        const splat = of(seen, 'npc.hit').find(o => o.index === goblinIndex)!.tick;
        expect(splat - swing).toBe(1);
    });

    // JmlR1NcDkGI (30 September 2006), 3:05.7 to 3:25.5, and 26,571 of 26,828 recorded
    it('cries out in the tick of each hitsplat, and in no other', () => {
        const cries = of(seen, 'message.PlaySound').filter(o => Number(o.soundId) === GOBLIN_HIT);
        const splats = of(seen, 'npc.hit').filter(o => o.index === goblinIndex);
        expect(cries.map(o => o.tick)).toEqual(splats.map(o => o.tick));
        expect(cries.map(o => Number(o.delay))).toEqual(splats.map(() => 0));
    });

    it('swings back two ticks after its first hitsplat', () => {
        const splat = of(seen, 'npc.hit').find(o => o.index === goblinIndex)!.tick;
        const swing = of(seen, 'npc.animation').find(o => o.index === goblinIndex && [309, 310].includes(Number(o.animation)))!.tick;
        expect(swing - splat).toBe(2);
    });
});

describe.each([
    ['a goblin, size 1', 'rs:goblin', 'Goblin', 1],
    ['a hill giant, size 2', 'rs:hill_giant', 'Hill Giant', 2],
])('%s, attacked from a corner', (_name, key, name, size) => {
    let scene: Scene;
    let player: { x: number; y: number };
    let target: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 257 });
        // Diagonal to the footprint's south-west corner
        scene.placePlayer({ at: { x: AT.x - 1, y: AT.y - 1 }, skills: { attack: 1, strength: 1, defence: 99, hitpoints: 99 } });
        await scene.spawnNpc(key, AT, 'SOUTH', { respawn: false });
        const { player: channel, time } = await scene.begin();
        const npc = (await channel.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await channel.click(npc.ref, 'Attack');
        await time.until({ observation: 'self.animation', where: { id: PUNCH }, maxTicks: 10 });
        const truth = scene.truth();
        player = truth.player.position;
        target = truth.npcs.find(n => n.key === key)!.position;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is struck only from a tile beside its footprint', () => {
        // How far outside the footprint the player stands on each axis: one on one axis and none on the other
        const outside = (p: number, low: number) => (p < low ? low - p : p > low + size - 1 ? p - (low + size - 1) : 0);
        const dx = outside(player.x, target.x);
        const dy = outside(player.y, target.y);
        expect([dx, dy].sort()).toEqual([0, 1]);
    });
});
