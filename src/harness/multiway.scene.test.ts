import type { Npc } from '@engine/world/actor/npc';
import { hasLineOfSight, hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { combatStateOf, setHitpoints, underAttackBy } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Multi-way combat: in a multi-way area every aggressive NPC in range goes for the player; anywhere else the
 * single-way rule leaves the player to whoever got there first.
 */
const targets = (scene: Scene, npc: Npc): string | null => scene.truth().npcs.find(found => found.index === npc.worldIndex)?.target ?? null;

describe('two scorpions in Barbarian Village, a multi-way area', () => {
    const SEED = 45;
    const START = { x: 3084, y: 3425 };
    const WEST = { x: 3082, y: 3424 };
    const EAST = { x: 3086, y: 3424 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let west: Npc;
    let east: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START, skills: { hitpoints: 50 } });
        west = await scene.spawnNpc('rs:scorpion', WEST);
        east = await scene.spawnNpc('rs:scorpion', EAST);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has both after the player', async () => {
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        await time.advance(6);
        expect(targets(scene, west)).toBe(scene.username);
        expect(targets(scene, east)).toBe(scene.username);
        expect((await player.look(2)).entities.filter(({ type, name }) => type === 'npc' && name === 'Scorpion').length).toBe(2);
    });
});

describe('two scorpions in Lumbridge, single-way', () => {
    const SEED = 46;
    const START = { x: 3223, y: 3221 };
    const NEAR = { x: 3225, y: 3221 };
    const FAR = { x: 3225, y: 3219 };

    let scene: Scene;
    let time: Lockstep;
    let near: Npc;
    let far: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START, skills: { hitpoints: 50 } });
        near = await scene.spawnNpc('rs:scorpion', NEAR);
        far = await scene.spawnNpc('rs:scorpion', FAR);
        const begun = await scene.begin();
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves the player to one of them', async () => {
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        // Both may set out, seeing the player in the same tick; only the first to strike goes on to
        const player = scene.world.findPlayer(scene.username)!;
        const struck = new Set<unknown>();
        for (let tick = 0; tick < 20; tick++) {
            underAttackBy(player).forEach(attacker => struck.add(attacker));
            await time.advance(1);
        }
        expect([near, far].filter(npc => struck.has(npc)).length).toBe(1);
    });
});

/**
 * Recorded in OSRS: told on the spot from up to 11 tiles off, a wall between or not; from further, once they have run up to 11 (npc-rules.ts).
 */
describe.each([
    { who: 'near by', from: 2, to: 2, wall: false, walks: false },
    { who: 'behind a wall', from: 4, to: 9, wall: true, walks: false },
    { who: 'fourteen tiles off', from: 14, to: 14, wall: false, walks: true },
])('a player under attack in single-way combat who clicks another NPC $who', ({ from, to, wall, walks }) => {
    const AT = { x: 3222, y: 3218 };
    const LINE = "I'm already under attack.";
    let scene: Scene;
    let told: { tick: number; apart: number } | null = null;
    let walked: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 397 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const attacker = await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const self = scene.world.findPlayer(scene.username)!;
        const tile = [...Array(31 * 31).keys()]
            .map(i => new Position(AT.x - 15 + (i % 31), AT.y - 15 + Math.floor(i / 31), 0))
            .find(at => {
                const apart = Math.max(Math.abs(at.x - AT.x), Math.abs(at.y - AT.y));
                const open = wall
                    ? !hasLineOfSight(self.position, at, 1, 1, self.instance)
                    : hasLineOfWalk(self.position, at, self.instance);
                return apart >= from && apart <= to && open && canStandAt(self.instance, at);
            })!;
        const other = await scene.world.spawnNpc('rs:goblin', tile, 'EAST', 0, null, { respawn: false });
        turnOn(attacker, self);
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        if (to <= 2) {
            await player.click(`npc:${other.worldIndex}`, 'Attack');
            // The client sends it after the server's tick: read in the next, from which the ticks are counted
            await time.advance(1);
        } else {
            // Further off than the scene's small window shows it, as a click there reaches the server
            void self.actionPipeline.call('npc_interaction', self, other, other.position, 'attack');
        }
        for (let tick = 1; tick <= 8 && !told; tick++) {
            const { observations } = await time.advance(1);
            if (observations.some(({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === LINE)) {
                told = { tick, apart: Math.max(Math.abs(self.position.x - tile.x), Math.abs(self.position.y - tile.y)) };
            }
        }
        walked = self.position.x !== AT.x || self.position.y !== AT.y;
        expect(self.interaction.active).toBe(false);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(walks ? 'runs up to eleven tiles from it, and is told there' : 'is told at once, with the 2006 full stop', () => {
        expect(told).not.toBeNull();
        expect(walked).toBe(walks);
        if (walks) {
            expect(told!.apart).toBeLessThanOrEqual(11);
            expect(told!.apart).toBeGreaterThanOrEqual(10);
        } else {
            expect(told!.tick).toBe(1);
        }
    });
});

/** Recorded 113 times in OSRS, without a click: the line in the very tick the second monster strikes, and auto-retaliate on that one. */
describe('a player shooting one goblin in single-way combat, whom another sets upon', () => {
    const AT = { x: 3222, y: 3218 };
    const [SHORTBOW, BRONZE_ARROW] = [841, 882];
    let scene: Scene;
    let ticks: { struck: number; told: number; lines: number };
    let target: string | null;
    let second: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113 });
        scene.placePlayer({
            at: AT,
            skills: { defence: 99, hitpoints: 99 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 50 } },
        });
        // Too far off to strike back before the other does
        const first = await scene.spawnNpc('rs:goblin', { x: AT.x, y: AT.y + 6 }, 'SOUTH', { respawn: false });
        second = await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const self = scene.world.findPlayer(scene.username)!;
        setHitpoints(first, 500);
        await player.click(`npc:${first.worldIndex}`, 'Attack');
        await time.advance(1);
        expect(combatStateOf(self).target).toBe(first);
        turnOn(second, self);
        const seen = (await time.advance(6)).observations;
        const lines = seen.filter(
            ({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === "I'm already under attack.",
        );
        ticks = {
            struck: seen.find(({ type, index }) => type === 'npc.animation' && index === second.worldIndex)?.tick ?? -1,
            told: lines[0]?.tick ?? -2,
            lines: lines.length,
        };
        target = combatStateOf(self).target === second ? 'the second' : null;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is told so once, as it strikes, leaves the first and turns on it', () => {
        expect(ticks.told).toBe(ticks.struck);
        expect(ticks.lines).toBe(1);
        expect(target).toBe('the second');
    });
});
