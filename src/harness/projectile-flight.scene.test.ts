import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Position } from '@engine/world/position';
import {
    ARROW,
    type ProjectileProfile,
    SPELL,
    THROWN,
    fireProjectile,
    flightDistance,
    spellProfile,
} from '@plugins/combat/core/projectiles';
import { spellByKey } from '@plugins/combat/core/spells';
import { magic } from '@plugins/combat/core/strategies/magic';
import type { PlayerChannel, ProjectileView } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/**
 * Where a projectile flies, as the client draws it: sampled every client loop (20 ms) from a client with the
 * `projectiles` command (RUNEJS_PROJECTILE_CLIENT_DIR names one, reading the newer sequence format; skipped otherwise). The server once wrote the end
 * tile's y before its x and locked on to the player before the one it meant, so shots at a player flew to the
 * mirrored tile; these land each kind of shot on what it was aimed at.
 */
const projectileClient = process.env.RUNEJS_PROJECTILE_CLIENT_DIR;
const describeWithProjectiles = describeNeeding('RUNEJS_PROJECTILE_CLIENT_DIR');

/** How far a landing may be from the target's centre, in tiles: a loop's flight at most, and some. */
const LANDED_WITHIN = 0.35;
const BRONZE_ARROW_TRAVEL = 10;
const WIND_STRIKE_TRAVEL = 91;
const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const ORIGINS = ['south_west', 'centre', 'centre_toward_target'] as const;

/** A ranged NPC config that is the given NPC, shooting a bronze arrow from the given origin. */
const shooterAs = (npc: string, origin: string) => ({
    as: npc,
    combat: { type: 'ranged', attack_range: 8, projectile: { travel: BRONZE_ARROW_TRAVEL }, projectile_origin: origin },
});
const AIR_RUNE = 556;
const MIND_RUNE = 558;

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
        // Five-tile shooters, one for each place a projectile may leave from
        writeFileSync(
            join(work, 'data', 'config', 'npcs', 'harness-origins.json'),
            JSON.stringify({
                ...Object.fromEntries(ORIGINS.map(origin => [`rs:harness_shooter_${origin}`, shooterAs('rs:king_black_dragon', origin)])),
                // Four tiles: its centre falls between tiles, and it leaves from the one south-west of it
                'rs:harness_shooter_centre_4': shooterAs('rs:red_dragon', 'centre'),
            }),
        );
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
        fireProjectile(npc, me(), BRONZE_ARROW_TRAVEL, Math.max(Math.abs(dx), Math.abs(dy)), THROWN);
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
        // An arrow's flight (71 cycles at five tiles), long enough to still be flying when the player moves
        fireProjectile(npc, me(), BRONZE_ARROW_TRAVEL, 5, ARROW);
        // The flight's first tick: launched, then the player moves a tile west before it lands
        const early = await follow(2);
        // There at once: a step that the client walks would still be under way as it lands
        me().appearAt(new Position(PLAYER.x - 1, PLAYER.y, 0));
        const late = await follow(3);
        npc.despawn();
        me().appearAt(new Position(PLAYER.x, PLAYER.y, 0));
        await time.advance(2);
        const flight = [...(early[0] ?? []), ...(late[0] ?? [])];
        expect(missedBy(flight, { x: PLAYER.x - 1, y: PLAYER.y })).toBeLessThan(LANDED_WITHIN);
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

    /** A man four tiles east shoots at the player with the profile; the flight as the client draws it. */
    const flightOf = async (profile: ProjectileProfile): Promise<{ flight: ProjectileView[]; from: { x: number; y: number } }> => {
        const npc = await spawn(4, 0);
        const from = { x: npc.position.x + 0.5, y: npc.position.y + 0.5 };
        fireProjectile(npc, me(), BRONZE_ARROW_TRAVEL, 4, profile);
        const [flight] = await follow(4);
        npc.despawn();
        await time.advance(1);
        return { flight, from };
    };

    it('flies each kind of attack as its own profile says', async () => {
        const arrow = await flightOf(ARROW);
        const thrown = await flightOf(THROWN);
        const strike = await flightOf(SPELL);
        const bind = await flightOf(spellProfile('rs:bind'));
        // Each comes down when its profile says: length and five or ten cycles a tile after it leaves
        for (const [shot, profile] of [
            [arrow, ARROW],
            [thrown, THROWN],
            [strike, SPELL],
            [bind, spellProfile('rs:bind')],
        ] as const) {
            expect(Math.abs(shot.flight.length - (profile.length + 4 * profile.step))).toBeLessThanOrEqual(2);
        }
        // An arrow leaves from its shooter, a spell half a tile out along its line
        const leftFrom = (shot: typeof arrow) => Math.hypot(shot.flight[0].x - shot.from.x, shot.flight[0].y - shot.from.y);
        expect(leftFrom(arrow)).toBeLessThan(0.35);
        expect(leftFrom(strike)).toBeGreaterThan(0.45);
        // A binding spell comes down to the ground, a strike at the body: 31 × 4 client units apart
        const landedAt = (shot: typeof arrow) => shot.flight[shot.flight.length - 1].height;
        expect(Math.abs(Math.abs(landedAt(bind) - landedAt(strike)) - 31 * 4)).toBeLessThanOrEqual(16);
    });

    it("shows a spell's impact as its projectile lands", async () => {
        const target = await spawn(4, 0);
        const caster = me();
        caster.skills.setLevel('magic', 50);
        caster.inventory.add({ itemId: AIR_RUNE, amount: 10 });
        caster.inventory.add({ itemId: MIND_RUNE, amount: 10 });
        // What the server tells the client to play on the target, and how many cycles from now
        const impacts: number[] = [];
        const play = target.playGraphics.bind(target);
        target.playGraphics = graphic => {
            impacts.push(typeof graphic === 'number' ? 0 : (graphic.delay ?? 0));
            play(graphic);
        };
        void magic(spellByKey('rs:wind_strike')!).perform(caster, target);
        const flights = await follow(5);
        target.despawn();
        await time.advance(2);
        const strike = flights.find(flight => flight[0].graphic === WIND_STRIKE_TRAVEL);
        expect(strike).toBeDefined();
        // The impact, a hit or a splash, starts on the cycle the projectile comes down: after the spell's launch
        // delay and the flight the client drew
        expect(impacts).toHaveLength(1);
        expect(Math.abs(impacts[0] - (SPELL.delay + strike!.length))).toBeLessThanOrEqual(2);
    });

    // Six tiles east and two south of the player, a five-tile NPC spans x+6 to x+10 and y-2 to y+2: its centre is
    // two tiles in, and the tile toward the player one west of that
    it.each([
        ['south_west', 'south_west', 0, 0],
        ['centre', 'centre', 2, 2],
        ['centre_toward_target', 'centre_toward_target', 1, 2],
        // A four-tile NPC there spans x+6 to x+9 and y-2 to y+1, and leaves from +(1, 1), as captures put Graardor's
        ['centre, four tiles wide,', 'centre_4', 1, 1],
    ] as const)("launches a big NPC's projectile from its %s tile", async (_origin, shooterKey, inX, inY) => {
        const shooter = await scene.world.spawnNpc(
            `rs:harness_shooter_${shooterKey}`,
            new Position(PLAYER.x + 6, PLAYER.y - 2, 0),
            'WEST',
            0,
            null,
            {
                respawn: false,
            },
        );
        await time.advance(1);
        const from = { x: shooter.position.x + inX + 0.5, y: shooter.position.y + inY + 0.5 };
        fireProjectile(shooter, me(), BRONZE_ARROW_TRAVEL, flightDistance(shooter, me()), THROWN);
        const [flight] = await follow(4);
        shooter.despawn();
        await time.advance(1);
        expect(Math.hypot(flight[0].x - from.x, flight[0].y - from.y)).toBeLessThan(0.4);
        expect(missedBy(flight, PLAYER)).toBeLessThan(LANDED_WITHIN);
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
