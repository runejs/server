import { cpSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Position } from '@engine/world/position';
import { fireProjectile } from '@plugins/combat/core/projectiles';
import type { PlayerChannel, ProjectileView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Where a projectile flies, as the client draws it: sampled every client loop (20 ms) from a client with the
 * `projectiles` command (RUNEJS_PROJECTILE_CLIENT_DIR names one, reading the newer sequence format; skipped otherwise). The server once wrote the end
 * tile's y before its x and locked on to the player before the one it meant, so shots at a player flew to the
 * mirrored tile; these land each kind of shot on what it was aimed at.
 */
const projectileClient = process.env.RUNEJS_PROJECTILE_CLIENT_DIR;
const describeWithProjectiles = projectileClient ? describe : describe.skip;

/** How far a landing may be from the target's centre, in tiles: a loop's flight at most, and some. */
const LANDED_WITHIN = 0.35;
const BRONZE_ARROW_TRAVEL = 10;
const WIND_STRIKE_TRAVEL = 91;
const SHORTBOW = 841;
const BRONZE_ARROW = 882;

describeWithProjectiles('a projectile, as the client flies it', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let work: string;

    const me = () => scene.world.findPlayer(scene.username)!;

    /**
     * Every projectile the client flies over the next `ticks`, sampled each loop once it has launched: its path, the
     * last sample where it came down.
     */
    const follow = async (ticks: number, until: () => boolean = () => false): Promise<ProjectileView[][]> => {
        const flights = new Map<number, ProjectileView[]>();
        for (let tick = 0; tick < ticks && !until(); tick++) {
            await time.advanceInSlices(30, async () => {
                for (const projectile of await player.projectiles()) {
                    if (projectile.launched) {
                        flights.set(projectile.ref, [...(flights.get(projectile.ref) ?? []), projectile]);
                    }
                }
            });
        }
        return [...flights.values()];
    };

    /** How far the landing is from the centre of a tile, in tiles. */
    const missedBy = (flight: ProjectileView[], tile: { x: number; y: number }) => {
        const landing = flight[flight.length - 1];
        return Math.hypot(landing.x - (tile.x + 0.5), landing.y - (tile.y + 0.5));
    };

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = projectileClient;
        // The client with the command reads the newer sequence format: the server builds its cache so, in a copy
        work = mkdtempSync(join(tmpdir(), 'runejs-projectile-flight-'));
        cpSync('data', join(work, 'data'), { recursive: true });
        scene = await Scene.create({ seed: 91, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build'), sequenceFormat: 'newer' });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 40, hitpoints: 99, defence: 99 },
            equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 50 } },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = clientDir;
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    const spawn = async (dx: number, dy: number): Promise<Npc> => {
        const npc = await scene.world.spawnNpc('rs:man', new Position(PLAYER.x + dx, PLAYER.y + dy, 0), 'SOUTH', 0, null, {
            respawn: false,
        });
        await time.advance(1);
        return npc;
    };

    it.each([
        ['north', 0, 4],
        ['north-east', 4, 4],
        ['east', 4, 0],
        ['south-east', 4, -4],
        ['south', 0, -4],
        ['south-west', -4, -4],
        ['west', -4, 0],
        ['north-west', -3, 5],
    ])("lands an NPC's projectile on the player from the %s", async (_direction, dx, dy) => {
        const npc = await spawn(dx, dy);
        fireProjectile(npc, me(), BRONZE_ARROW_TRAVEL, Math.max(Math.abs(dx), Math.abs(dy)));
        const flights = await follow(4);
        npc.despawn();
        expect(flights).toHaveLength(1);
        const [flight] = flights;
        // It leaves the NPC and comes down on the player, and the client knew which player to follow
        expect(Math.hypot(flight[0].x - (npc.position.x + 0.5), flight[0].y - (npc.position.y + 0.5))).toBeLessThan(1.5);
        expect(missedBy(flight, PLAYER)).toBeLessThan(LANDED_WITHIN);
        expect(flight[flight.length - 1].cyclesLeft).toBeLessThanOrEqual(1);
    });

    it('follows a player who steps aside while it flies', async () => {
        const npc = await spawn(5, 2);
        fireProjectile(npc, me(), BRONZE_ARROW_TRAVEL, 5);
        // The flight's first tick: launched, then the player moves a tile west before it lands
        const early = await follow(2);
        me().teleport(new Position(PLAYER.x - 1, PLAYER.y, 0));
        const late = await follow(3);
        npc.despawn();
        const flight = [...(early[0] ?? []), ...(late[0] ?? [])];
        expect(missedBy(flight, { x: PLAYER.x - 1, y: PLAYER.y })).toBeLessThan(LANDED_WITHIN);
        me().teleport(new Position(PLAYER.x, PLAYER.y, 0));
        await time.advance(2);
    });

    it("lands the player's own arrow on the NPC it shoots", async () => {
        const target = await spawn(4, 2);
        const at = { x: target.position.x, y: target.position.y };
        const seen = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === target.worldIndex);
        expect(seen).toBeDefined();
        await player.click(seen!.ref, 'Attack');
        const flights = await follow(6);
        const arrows = flights.filter(
            flight =>
                flight[0].graphic === BRONZE_ARROW_TRAVEL &&
                Math.hypot(flight[0].x - (PLAYER.x + 0.5), flight[0].y - (PLAYER.y + 0.5)) < 1.5,
        );
        expect(arrows.length).toBeGreaterThan(0);
        // The man walks up to fight back: each arrow lands where he is as it comes down, within a tile of his start
        for (const arrow of arrows) {
            expect(missedBy(arrow, at)).toBeLessThan(1.5);
        }
        target.despawn();
        await time.advance(2);
    });

    it("lands a cutscene's projectile on the player it names, and on the tile it names", async () => {
        const stage = { x: 2758, y: 3500 };
        const at = { x: 2760, y: 3501 };
        const tile = { x: 2754, y: 3503 };
        const cutscene = Cutscene.parse({
            id: 'harness_projectiles',
            stage: { around: stage },
            player: { at, face: 'WEST' },
            actors: { merlin: { npc: 'rs:merlin', at: { x: 2762, y: 3497 }, face: 'WEST' } },
            steps: [
                { at: 1, projectile: { from: 'merlin', to: 'player', gfx: WIND_STRIKE_TRAVEL, ticks: 2 } },
                { at: 5, projectile: { from: 'merlin', to: tile, gfx: WIND_STRIKE_TRAVEL, ticks: 2 } },
            ],
            length: 9,
        });
        let over = false;
        playCutscene(me(), cutscene).then(() => (over = true));
        // Followed until the cutscene is over, its fades and all
        const flights = (await follow(40, () => over)).filter(flight => flight[0].graphic === WIND_STRIKE_TRAVEL);
        expect(over).toBe(true);
        expect(flights).toHaveLength(2);
        expect(flights[0][0].lockOn).toBeLessThan(0);
        expect(missedBy(flights[0], at)).toBeLessThan(LANDED_WITHIN);
        expect(flights[1][0].lockOn).toBe(0);
        expect(missedBy(flights[1], tile)).toBeLessThan(LANDED_WITHIN);
    });
});
