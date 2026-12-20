import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Safespots: an NPC chases with the naive step (diagonal, else along x, else along y, as rsmod's findNaivePath and
 * 2004Scape have it) and never finds a way round, so an obstacle straight between it and a player who attacks from
 * range holds it where it is. A guard behind a rock and a railing is shot with a bow, and one behind a table hit with
 * Wind Strike: it is hit, it never gets past, and it never hits back. The rock and the table are solid but let
 * arrows and spells over them (the cache's opcode 18); the railing is a wall on the tile edges that arrows cross.
 */

const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const AIR_RUNE = 556;
const MIND_RUNE = 558;
const SPELLBOOK = 192;
const WIND_STRIKE = 0;
const ROCK = 436;
const TABLE = 598;
/** A railing, which an arrow passes; a fence (2068) stops it, and the player would walk round. */
const RAILING = 14;

const PLAYER = { x: 3222, y: 3218 };
/** The obstacle two tiles north of the player, the guard three. */
const OBSTACLE_ROW = PLAYER.y + 2;
const GUARD = { x: PLAYER.x, y: PLAYER.y + 3 };

interface Held {
    hitsOnGuard: number;
    hitsOnPlayer: number;
    /** The furthest south the guard got. */
    guardMinY: number;
    playerMoved: boolean;
}

const holdTicks = 30;

const safespot = async (seed: number, obstacle: 'rock' | 'table' | 'railing', style: 'ranged' | 'magic'): Promise<Held> => {
    const scene = await Scene.create({ seed });
    try {
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 40, magic: 40, hitpoints: 40 },
            ...(style === 'ranged'
                ? { equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 100 } } }
                : {
                      inventory: [
                          { itemId: AIR_RUNE, amount: 100 },
                          { itemId: MIND_RUNE, amount: 100 },
                      ],
                  }),
            settings: { autoRetaliateEnabled: false },
        });
        if (obstacle === 'railing') {
            // A wall on the south edge of each tile in the guard's row, from two west of it to two east
            for (let x = GUARD.x - 2; x <= GUARD.x + 2; x++) {
                scene.spawnObject({ id: RAILING, at: { x, y: GUARD.y }, type: 0, orientation: 3 });
            }
        } else {
            scene.spawnObject({ id: obstacle === 'rock' ? ROCK : TABLE, at: { x: PLAYER.x, y: OBSTACLE_ROW }, type: 10 });
        }
        const guard: Npc = await scene.spawnNpc('rs:guard', GUARD);
        const { player, time } = await scene.begin();
        await time.advance(2);

        const seen: Observation[] = [];
        let guardMinY = guard.position.y;
        const watch = async (ticks: number) => {
            for (let tick = 0; tick < ticks; tick++) {
                seen.push(...(await time.advance(1)).observations);
                guardMinY = Math.min(guardMinY, guard.position.y);
            }
        };
        const guardRef = async (channel: PlayerChannel) =>
            (await channel.look(8)).entities.find(entity => entity.type === 'npc' && entity.index === guard.worldIndex)!.ref;

        if (style === 'ranged') {
            await player.click(await guardRef(player), 'Attack');
            await watch(holdTicks);
        } else {
            for (let cast = 0; cast < 5; cast++) {
                await player.openTab(6);
                await time.advance(1);
                await player.click(`widget:${(SPELLBOOK << 16) | WIND_STRIKE}`);
                await player.click(await guardRef(player), 'Cast');
                await watch(holdTicks / 5);
            }
        }
        const me = scene.world.findPlayer(scene.username)!;
        return {
            hitsOnGuard: seen.filter(o => o.type === 'npc.hit' && (o as { index?: number }).index === guard.worldIndex).length,
            hitsOnPlayer: seen.filter(o => o.type === 'self.hit').length,
            guardMinY,
            playerMoved: me.position.x !== PLAYER.x || me.position.y !== PLAYER.y,
        };
    } finally {
        await scene.destroy();
    }
};

describe('safespots', () => {
    const results: Partial<Record<string, Held>> = {};

    it('holds a guard behind a rock while a bow hits it over the rock', async () => {
        const held = (results.rock = await safespot(81, 'rock', 'ranged'));
        expect(held.playerMoved).toBe(false);
        expect(held.hitsOnGuard).toBeGreaterThan(0);
        expect(held.guardMinY).toBeGreaterThan(OBSTACLE_ROW);
        expect(held.hitsOnPlayer).toBe(0);
    }, 240_000);

    it('holds a guard behind a railing while a bow hits it across the railing', async () => {
        const held = await safespot(82, 'railing', 'ranged');
        expect(held.playerMoved).toBe(false);
        expect(held.hitsOnGuard).toBeGreaterThan(0);
        expect(held.guardMinY).toBe(GUARD.y);
        expect(held.hitsOnPlayer).toBe(0);
    }, 240_000);

    it('holds a guard behind a table while Wind Strike hits it over the table', async () => {
        const held = await safespot(83, 'table', 'magic');
        expect(held.playerMoved).toBe(false);
        expect(held.hitsOnGuard).toBeGreaterThan(0);
        expect(held.guardMinY).toBeGreaterThan(OBSTACLE_ROW);
        expect(held.hitsOnPlayer).toBe(0);
    }, 240_000);
});

/**
 * Melee reach from the NPC's side: rsmod's `reached` with shape -2 never counts a diagonal tile, so a guard that
 * finds itself on the player's corner steps to a side before it swings. The player shoots it from where they stand.
 */
describe('a guard on the corner of a player who shoots it', () => {
    const positionsWhenHit: Array<{ dx: number; dy: number }> = [];

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 84 });
        try {
            scene.placePlayer({
                at: PLAYER,
                skills: { ranged: 40, hitpoints: 60, defence: 1 },
                equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 100 } },
                settings: { autoRetaliateEnabled: false },
            });
            const guard = await scene.spawnNpc('rs:guard', { x: PLAYER.x + 1, y: PLAYER.y + 1 });
            const { player, time } = await scene.begin();
            await time.advance(2);
            const ref = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === guard.worldIndex)!.ref;
            await player.click(ref, 'Attack');
            for (let tick = 0; tick < 30; tick++) {
                const step = (await time.advance(1)).observations;
                if (step.some(o => o.type === 'self.hit')) {
                    positionsWhenHit.push({ dx: Math.abs(guard.position.x - PLAYER.x), dy: Math.abs(guard.position.y - PLAYER.y) });
                }
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('swings only from beside the player, never from the corner', () => {
        expect(positionsWhenHit.length).toBeGreaterThan(0);
        for (const { dx, dy } of positionsWhenHit) {
            expect(dx + dy).toBe(1);
        }
    });
});
