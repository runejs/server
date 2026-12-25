import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { findItem, findNpc, kindRegistries, objectId } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { die } from '@plugins/combat/core/death';
import { cacheStale } from '@plugins/player/client-cache';
import { builtArchives, builtCacheCrcs } from '@server/game/game-server';
import { describeWithLockedMod, lockedMod } from './locked-mods';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The God Wars slice (the gwd mod mods.lock.json pins), on a server with the newer sequence format and the harness's
 * client, which reads group 64. In by the hole on
 * Trollheim with a rope; through the stronghold's door with a hammer; Bandos followers fought, the first by hand and
 * the rest killed as a killing blow would, to 40 kill count; through Graardor's door, which takes it; a fight with
 * Graardor and his sergeants; his drop picked up.
 */
// The mod is the one mods.lock.json pins, loaded from .cache/mods as a server with no mods list loads it
const describeWithGwd = describeWithLockedMod('gwd', lockedMod('gwd'));

describeWithGwd('the God Wars Dungeon, Bandos', () => {
    const KILL_COUNT = 'gwd:bandos_kill_count';
    /** Barrows' walkable overlay, its brothers' heads hidden: where the hook shows the count. */
    const KILL_COUNT_OVERLAY = 24;
    let work: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = () => scene.world.findPlayer(scene.username)!;
    const at = () => ({ x: me().position.x, y: me().position.y, level: me().position.level });
    const killCount = () => (me().savedMetadata[KILL_COUNT] as number | undefined) ?? 0;
    // The sounds the server sends the player, its own and those at a place, by id, into the record listen() last
    // started. Each player's packets are wrapped once (a relog brings new ones) and put back after all the tests, so
    // a test that fails part-way leaves nothing wrapped twice.
    let heard: number[] = [];
    let placed: { id: number; radius?: number; delay?: number }[] = [];
    const unwrap: (() => void)[] = [];
    const wrapped = new WeakSet<object>();
    const listen = (): number[] => {
        const packets = me().outgoingPackets;
        if (!wrapped.has(packets)) {
            wrapped.add(packets);
            const { playSound, playSoundAtPosition } = packets;
            packets.playSound = (id, ...rest) => {
                heard.push(id);
                playSound.call(packets, id, ...rest);
            };
            packets.playSoundAtPosition = (id, x, y, plays, radius, delay) => {
                heard.push(id);
                placed.push({ id, radius, delay });
                playSoundAtPosition.call(packets, id, x, y, plays, radius, delay);
            };
            unwrap.push(() => {
                packets.playSound = playSound;
                packets.playSoundAtPosition = playSoundAtPosition;
            });
        }
        heard = [];
        placed = [];
        return heard;
    };
    const npcOf = (key: string) => scene.world.npcList.find(npc => npc?.key === key && !isDying(npc));
    const soundOf = (key: string) => kindRegistries.sounds.idOf(key)!;
    const until = async (done: () => boolean, ticks: number) => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        return done();
    };
    /** His sergeants fight on once he is down: the player has to outlast them, and a death says so itself. */
    const keepAlive = (): void => {
        expect(isDying(me())).toBe(false);
        me().skills.setLevel('hitpoints', 99);
    };
    const followers = (): Npc[] =>
        scene.world.npcList.filter((npc): npc is Npc => !!npc && !isDying(npc) && !!findNpc(npc.key)?.metadata?.bandos_follower);

    beforeAll(async () => {
        work = mkdtempSync(join(tmpdir(), 'runejs-gwd-slice-'));
        cpSync('data', join(work, 'data'), { recursive: true });
        scene = await Scene.create({ seed: 67, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build'), sequenceFormat: 'newer' });
        scene.placePlayer({
            at: { x: 2906, y: 3740 },
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, prayer: 99 },
            inventory: [findItem('rs:rope')!.gameId, findItem('rs:hammer')!.gameId],
            equipment: { main_hand: findItem('rs:abyssal_whip')!.gameId },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        for (const put of unwrap) {
            put();
        }
        jest.restoreAllMocks();
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    it('lets a player tie a rope to the hole on Trollheim and climb down into the dungeon', async () => {
        const hole = `object:${objectId('gwd:hole')}@2908,3740`;
        expect((await player.menuFor(hole)).options).toContain('Tie-rope');
        await player.click(hole, 'Tie-rope');
        expect(await until(() => !me().inventory.has(findItem('rs:rope')!.gameId), 10)).toBe(true);
        // Their rope is in the hole now, for them: it offers Climb-down
        const roped = `object:${objectId('gwd:hole_2')}@2908,3740`;
        await time.advance(2);
        await player.click(roped, 'Climb-down');
        expect(await until(() => at().y > 5000, 10)).toBe(true);
        expect(at()).toEqual({ x: 2882, y: 5311, level: 2 });
        await time.advance(2);
        expect((await player.look()).interfaces.walkable).toBe(24);
        expect(killCount()).toBe(0);
    });

    it('opens the stronghold with a hammer', async () => {
        // The main cavern, east of the stronghold's door; the stronghold is west of it
        const outside = { x: 2852, y: 5333 };
        expect((await player.walkTo(outside.x, outside.y)).targetReachable).toBe(true);
        expect(await until(() => at().x === outside.x && at().y === outside.y, 80)).toBe(true);
        // Without a hammer it stays shut, wherever beside it the player stands (walking up puts them on its tile)
        const hammer = findItem('rs:hammer')!.gameId;
        me().inventory.remove(me().inventory.findIndex(hammer));
        await player.click(`object:${objectId('gwd:big_door_2')}@2851,5333`, 'Bang');
        await time.advance(4);
        expect(at().x).toBeGreaterThanOrEqual(2851);
        me().inventory.add(hammer);
        // 70 Strength not boosted (the wiki): 60 boosted to 75 is refused
        const strength = me().skills.strength.exp;
        me().skills.setExp('strength', me().skills.getExpForLevel(60));
        me().skills.setLevel('strength', 75);
        await player.click(`object:${objectId('gwd:big_door_2')}@2851,5333`, 'Bang');
        await time.advance(6);
        expect(at().x).toBeGreaterThanOrEqual(2851);
        me().skills.setExp('strength', strength);
        me().skills.setLevel('strength', 99);
        const heard = listen();
        await player.click(`object:${objectId('gwd:big_door_2')}@2851,5333`, 'Bang');
        // Captured: held where they stand, the gong (71) rings and they step through three ticks after the swing
        let lastStill = -1;
        let stepped = -1;
        let rang = -1;
        let previous = `${at().x},${at().y}`;
        for (let tick = 0; tick < 12 && stepped < 0; tick++) {
            await time.advance(1);
            const now = `${at().x},${at().y}`;
            if (rang < 0 && heard.includes(71)) rang = tick;
            if (at().x === 2850) stepped = tick;
            else if (now === previous) lastStill = lastStill < 0 ? tick - 1 : lastStill;
            else lastStill = -1;
            previous = now;
        }
        expect(stepped).toBeGreaterThanOrEqual(0);
        expect(rang).toBe(stepped);
        expect(stepped - lastStill).toBeGreaterThanOrEqual(3);
    });

    const targetingMe = () => followers().filter(npc => combatStateOf(npc).target === me());

    const wearBoots = () => me().equipment.set(equipmentIndex('feet'), { itemId: findItem('gwd:bandos_boots')!.gameId, amount: 1 }, false);

    it('leaves a player wearing a Bandos item alone, among the followers', async () => {
        wearBoots();
        const middle = { x: 2842, y: 5345 };
        expect((await player.walkTo(middle.x, middle.y)).targetReachable).toBe(true);
        expect(await until(() => at().x === middle.x && at().y === middle.y, 60)).toBe(true);
        await time.advance(20);
        const near = followers().filter(npc => Math.max(Math.abs(npc.position.x - middle.x), Math.abs(npc.position.y - middle.y)) <= 6);
        expect(near.length).toBeGreaterThan(0);
        expect(targetingMe()).toEqual([]);
        me().equipment.remove(equipmentIndex('feet'), false);
    });

    it('counts a follower that comes for a player without one, fought to death', async () => {
        // Followers wander: how soon one is in reach of the player depends on the rolls, so this waits on it
        expect(await until(() => targetingMe().length > 0, 200)).toBe(true);
        const follower = targetingMe()[0];
        // Two followers at once on a maxed player is a coin toss on the seed's rolls; this is about the count, so the
        // player is given hitpoints enough to see the fight through
        me().skills.setLevel('hitpoints', 400);
        await player.click(`npc:${follower.worldIndex}`, 'Attack');
        expect(await until(() => killCount() === 1, 150)).toBe(true);
    });

    it('takes kill count to 40', async () => {
        // A tally, not a fight: since big NPCs step diagonally, as OSRS's do, enough followers reach a player with no
        // Bandos item to bring them low in the fight above, so the player eats up and puts the boots on, and the
        // followers leave them be while the count goes up
        me().skills.setLevel('hitpoints', me().skills.getLevelForExp(me().skills.hitpoints.exp));
        wearBoots();
        while (killCount() < 40) {
            const next = followers()[0];
            if (!next) {
                await time.advance(5);
                continue;
            }
            // As a killing blow would: the death runs over ticks of its own
            void die(next, me());
            await time.advance(1);
        }
        expect(killCount()).toBeGreaterThanOrEqual(40);
        // The last of them are still falling, and count for the player whether they are in the world by then or have been away
        await time.advance(10);
    });

    it('keeps the kill count through a logout inside the dungeon, and shows it again on logging in', async () => {
        const before = killCount();
        await scene.relog(time);
        expect(killCount()).toBe(before);
        // Logging in is no step into the dungeon: the overlay comes back all the same, with the kept count
        await time.advance(2);
        const shown = await player.interfaces();
        expect(shown.interfaces.walkable).toBe(KILL_COUNT_OVERLAY);
        expect((shown.widgets.walkable ?? []).map(widget => widget.text)).toContain(`Bandos kill count: ${before}`);
        wearBoots();
    });

    it("lets them through Graardor's door for 40 kill count, Graardor himself again while his room was empty", async () => {
        const graardor = npcOf('gwd:general_graardor')!;
        const hitpoints = findNpc('gwd:general_graardor')!.skills!.hitpoints!;
        // No one in his room: hurt, he is whole again the next tick
        graardor.skills.setLevel('hitpoints', 100);
        await time.advance(2);
        expect(graardor.skills.hitpoints.level).toBe(hitpoints);
        const outside = { x: 2862, y: 5354 };
        expect((await player.walkTo(outside.x, outside.y)).targetReachable).toBe(true);
        expect(await until(() => at().x === outside.x && at().y === outside.y, 80)).toBe(true);
        const before = killCount();
        await player.click(`object:${objectId('gwd:big_door_3')}@2863,5354`, 'Open');
        expect(await until(() => at().x === 2864, 10)).toBe(true);
        expect(killCount()).toBe(before - 40);
        // It swings open as they go through (captured): the open door (26506) and its leaf (26507) on its tile, two
        // ticks, then shut again
        const door = new Position(2863, 5354, 2);
        const standing = (key: string) => scene.world.findObjectAtLocation(me(), objectId(key)!, door).object !== null;
        expect(standing('gwd:object_26506')).toBe(true);
        expect(standing('gwd:object_26507')).toBe(true);
        await time.advance(2);
        expect(standing('gwd:object_26506')).toBe(false);
        expect(standing('gwd:big_door_3')).toBe(true);
        // With someone in his room, a wound stays (and the player, set on by all four in a multi-way room, is kept
        // standing between the tests)
        graardor.skills.setLevel('hitpoints', 200);
        await until(() => {
            me().skills.setLevel('hitpoints', 99);
            return false;
        }, 2);
        // Not made whole (it may regenerate a point meanwhile)
        expect(graardor.skills.hitpoints.level).toBeGreaterThanOrEqual(200);
        expect(graardor.skills.hitpoints.level).toBeLessThan(hitpoints);
        graardor.skills.setLevel('hitpoints', hitpoints);
    });

    it("serves GWD's own sounds from archive 4, each the mod's bytes at its number, to the client's cache too", () => {
        const mod = lockedMod('gwd') as { dir: string };
        const built = Js5Store.open(join(work, 'build'));
        const client = Js5Store.open(resolve('.harness', 'client-cache'));
        const sounds = readdirSync(join(mod.dir, 'cache', 'sounds')).map(file => file.replace(/\.dat$/, ''));
        expect(sounds.length).toBe(9);
        for (const slug of sounds) {
            const id = soundOf(`gwd:${slug}`);
            // Past the 435's 3,239: the registry's number, not OSRS's
            expect(id).toBeGreaterThanOrEqual(3239);
            const bytes = readFileSync(join(mod.dir, 'cache', 'sounds', `${slug}.dat`));
            expect(built.groupFiles(4, id).get(0)).toEqual(bytes);
            expect(client.groupFiles(4, id).get(0)).toEqual(bytes);
        }
        expect(builtArchives).toContain(4);
    });

    it('fights General Graardor and his sergeants, and picks up what he drops', async () => {
        me().skills.setLevel('hitpoints', 99);
        await player.camera('up', 60);
        await until(() => {
            me().skills.setLevel('hitpoints', 99);
            return false;
        }, 2);
        const graardor = scene.world.npcList.find(npc => npc?.key === 'gwd:general_graardor')!;
        expect(graardor).toBeDefined();
        const sergeants = ['gwd:sergeant_strongstack', 'gwd:sergeant_steelwill', 'gwd:sergeant_grimspike'];
        expect(sergeants.every(key => scene.world.npcList.some(npc => npc?.key === key))).toBe(true);
        // What the server sends the player as they fight back: the projectiles, and each graphic on whom it plays
        const spot = (key: string) => kindRegistries.spotanims.idOf(key)!;
        const seen = new Set<string>();
        const rocks: {
            from: { x: number; y: number };
            to: { x: number; y: number };
            heights: number[];
            delay: number;
            end: number;
            slope?: number;
            offset?: number;
        }[] = [];
        jest.spyOn(me().outgoingPackets, 'sendProjectile').mockImplementation(function (this: unknown, ...args) {
            seen.add(`projectile ${args[3]}`);
            if (args[3] === spot('gwd:general_graardor_projectile')) {
                const [from, dx, dy, , start, end, speed, , delay, slope, offset] = args;
                rocks.push({
                    from: { x: from.x, y: from.y },
                    to: { x: from.x + dx, y: from.y + dy },
                    heights: [start, end],
                    delay,
                    end: speed,
                    slope,
                    offset,
                });
            }
            return OutboundPacketHandler.prototype.sendProjectile.apply(this, args);
        });
        for (const actor of [me(), graardor, ...sergeants.map(key => scene.world.npcList.find(npc => npc?.key === key)!)]) {
            const play = actor.playGraphics.bind(actor);
            jest.spyOn(actor, 'playGraphics').mockImplementation(graphic => {
                seen.add(`${actor === me() ? 'player' : (actor as Npc).key} ${typeof graphic === 'number' ? graphic : graphic.id}`);
                play(graphic);
            });
        }
        // As the captures have them (GWD-RESEARCH.md): Graardor's smash, his ice on himself, the rock, and on the
        // player the wind wave's impact on a hit or the splash on a miss; the sergeants' launches and projectiles
        const expected: (string | string[])[] = [
            `gwd:general_graardor ${spot('gwd:general_graardor_spot')}`,
            `projectile ${spot('gwd:general_graardor_projectile')}`,
            ['player 160', 'player 85'],
            `gwd:sergeant_steelwill ${spot('gwd:sergeant_steelwill_launch')}`,
            `projectile ${spot('gwd:sergeant_steelwill_projectile')}`,
            `gwd:sergeant_grimspike ${spot('gwd:sergeant_grimspike_launch')}`,
            `projectile ${spot('gwd:sergeant_grimspike_projectile')}`,
        ];
        const heard = listen();
        await player.click(`npc:${graardor.worldIndex}`, 'Fight');
        const hitpoints = me().skills.hitpoints.level;
        // He and his sergeants fight back
        expect(await until(() => me().skills.hitpoints.level < hitpoints, 20)).toBe(true);
        // Strongstack's swing sounds as live: the goblins' attack, 469. Graardor's punch (with his melee only),
        // Steelwill's cast and Grimspike's axe are GWD's own, the mod's sounds at the numbers its registry gave them
        const sounds = [
            469,
            soundOf('gwd:godwars_bandos_avatar_attack'),
            soundOf('gwd:godwars_bandos_magic_cast'),
            soundOf('gwd:godwars_axe_throw'),
            soundOf('gwd:godwars_bandos_magic_impact'),
        ];
        // Kept standing until every one of their graphics has played and every sound been heard: which way Graardor
        // attacks is rolled (a smash one time in three), so how long that takes depends on the rolls, not the test
        const allSeen = await until(() => {
            me().skills.setLevel('hitpoints', 99);
            return (
                expected.every(graphic => (Array.isArray(graphic) ? graphic.some(one => seen.has(one)) : seen.has(graphic))) &&
                sounds.every(sound => heard.includes(sound))
            );
        }, 300);
        expect(allSeen).toBe(true);
        expect(heard).toEqual(expect.arrayContaining(sounds));
        // Steelwill's cast and the axe are heard ten tiles around as they are made, and his impact where it lands, as it does
        const at = (key: string) => placed.filter(sound => sound.id === soundOf(key));
        for (const key of ['gwd:godwars_bandos_magic_cast', 'gwd:godwars_axe_throw']) {
            expect(at(key).length).toBeGreaterThan(0);
            expect(at(key).every(sound => sound.radius === 10 && sound.delay === 0)).toBe(true);
        }
        expect(at('gwd:godwars_bandos_magic_impact').length).toBeGreaterThan(0);
        expect(at('gwd:godwars_bandos_magic_impact').every(sound => sound.radius === 10 && Number(sound.delay) >= 46)).toBe(true);
        // Graardor's rock flies as captured: from his south-west tile and one each way, from the ground to the ground,
        // launched at cycle 31 and down at 65 and five a tile from his nearest edge (70 beside him, 62 of 62), at a slope from
        // 8 to 23, 200 along its line
        expect(rocks.length).toBeGreaterThan(0);
        for (const rock of rocks) {
            expect(rock.from).toEqual({ x: graardor.position.x + 1, y: graardor.position.y + 1 });
            expect(rock.heights).toEqual([0, 0]);
            expect(rock.delay).toBe(31);
            const { x, y } = graardor.position;
            const beyond = (at: number, from: number) => Math.max(at - (from + graardor.size - 1), from - at, 0);
            expect(rock.end).toBe(65 + 5 * Math.max(beyond(rock.to.x, x), beyond(rock.to.y, y)));
            expect(rock.slope).toBeGreaterThanOrEqual(8);
            expect(rock.slope).toBeLessThanOrEqual(23);
            expect(rock.offset).toBe(200);
        }
        // The projectile and graphics spies (the sounds stay recorded: listen() starts a new record)
        jest.restoreAllMocks();
        const dying = listen();
        void die(graardor, me());
        // He falls the tick after the blow, or the one after that when he was on his way (monster-falls.scene)
        const falling = await time.until({
            observation: 'npc.animation',
            where: { index: graardor.worldIndex, animation: 7020 },
            maxTicks: 3,
        });
        expect(falling.observations.some(o => o.type === 'npc.animation' && o.animation === 7020)).toBe(true);
        // His death runs 8 ticks from its sequence before he is gone (captured, 76 of 76), his 7020 played out
        let gone = 0;
        while (graardor.exists && gone < 12) {
            await time.advance(1);
            keepAlive();
            gone++;
        }
        expect(gone).toBe(8);
        const bones = findItem('rs:bones_big')!.gameId;
        // His death runs its ticks, then the big bones he always drops lie where he fell
        let drop: { ref: string; at: { x: number; y: number } } | undefined;
        for (let tick = 0; tick < 15 && !drop; tick++) {
            await time.advance(1);
            keepAlive();
            drop = (await player.look()).groundItems.find(item => item.id === bones);
        }
        expect(drop).toBeDefined();
        expect(dying).toContain(soundOf('gwd:godwars_bandos_avatar_death'));
        // Where he fell is the dice's: up to the bones first, his sergeants standing about them
        me().teleport(new Position(drop!.at.x, drop!.at.y, me().position.level));
        await time.advance(1);
        keepAlive();
        await clickInView(player, time, drop!.ref, 'Take');
        const taken = await until(() => {
            keepAlive();
            return me().inventory.has(bones);
        }, 20);
        expect(taken).toBe(true);
        expect(me().savedMetadata['gwd:general_graardor_kills']).toBe(1);
    });

    it('brings a bodyguard that is dead when Graardor respawns back with him, before its own time', async () => {
        const steelwill = npcOf('gwd:sergeant_steelwill')!;
        const diedAt = scene.world.currentTick;
        const heard = listen();
        void die(steelwill, me());
        // Graardor died a little before Steelwill: his respawn comes first, and Steelwill with it
        const back = await until(() => {
            me().skills.setLevel('hitpoints', 99);
            return npcOf('gwd:general_graardor') !== undefined;
        }, findNpc('gwd:general_graardor')!.respawnTime! + 20);
        expect(back).toBe(true);
        // A sergeant dies with the goblins' death, 471
        expect(heard).toContain(471);
        expect(await until(() => npcOf('gwd:sergeant_steelwill') !== undefined, 3)).toBe(true);
        expect(scene.world.currentTick - diedAt).toBeLessThan(findNpc('gwd:sergeant_steelwill')!.respawnTime!);
    });

    it('takes the kill count off the screen as the player leaves the dungeon', async () => {
        expect((await player.interfaces()).interfaces.walkable).toBe(KILL_COUNT_OVERLAY);
        // One is still falling as they go: it counts for no one outside
        void die(followers()[0], me());
        me().teleport(new Position(3222, 3218, 0));
        await time.advance(10);
        expect((await player.interfaces()).interfaces.walkable ?? -1).toBe(-1);
        expect(killCount()).toBe(0);
    });
});

/**
 * A client started before the mod was deployed holds the cache built without it; logging in to the server that
 * builds it, it is told once to restart, and the restarted client, holding the new build, never again. Two real
 * builds: one without gwd (the 435 sequence format leaves it out, as every server does until the release) and one
 * with it.
 */
describeWithGwd('the stale notice when gwd is deployed', () => {
    let work: string;

    beforeAll(() => {
        work = mkdtempSync(join(tmpdir(), 'runejs-gwd-stale-'));
        cpSync('data', join(work, 'data'), { recursive: true });
    });

    afterAll(() => {
        rmSync(work, { recursive: true, force: true });
    });

    const build = async (sequenceFormat: '435' | 'newer') => {
        const scene = await Scene.create({
            seed: 68,
            dataDir: join(work, 'data'),
            builtCacheDir: join(work, `build-${sequenceFormat}`),
            sequenceFormat,
        });
        const crcs = [...builtCacheCrcs];
        const archives = [...builtArchives];
        await scene.destroy();
        return { crcs, archives };
    };

    it('fires once for a client from before the mod, and never for one from after', async () => {
        const before = await build('435');
        const after = await build('newer');
        expect(after.archives).toEqual(expect.arrayContaining([0, 1, 2, 5, 7]));
        expect(cacheStale(after.crcs, before.crcs, after.archives)).toBe(true);
        expect(cacheStale(after.crcs, after.crcs, after.archives)).toBe(false);
    }, 600_000);
});
