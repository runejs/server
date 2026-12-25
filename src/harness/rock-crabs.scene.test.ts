import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf, hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { isStruckBeside } from '@plugins/combat/core/npc-rules';
import { withinMeleeReach } from '@plugins/combat/core/reach';
import { setSpecialArmed } from '@plugins/combat/core/specials';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import { playerStrategy } from '@plugins/combat/core/strategies/player';
import { TOLERANCE_TICKS } from '@plugins/combat/core/tolerance';
import { AWAKE_TICKS } from '@plugins/world/fremennik/rock-crabs.plugin';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Rocks that are crabs (world/fremennik/rock-crabs.plugin.ts): they lie still until somebody comes near, wake as they reach them,
 * strike the tick after, and are rocks again on their own tile a set time later. Recorded in OSRS, 373 of them.
 */
describe.each([
    ['a rock crab', 'rs:rocks', 'rs:rock_crab', 'Rock Crab', 1, 50, 1312, undefined],
    ['a small rock crab', 'rs:rocks:1268', 'rs:rock_crab:1267', 'Rock Crab', 1, 50, 1312, undefined],
    ['a giant rock crab', 'rs:boulder:2453', 'rs:giant_rock_crab', 'Giant Rock Crab', 2, 180, 2368, undefined],
    ['a giant rock crab further down', 'rs:boulder:2886', 'rs:giant_rock_crab:2885', 'Giant Rock Crab', 2, 180, 2368, undefined],
    ['a rock lobster', 'rs:rock:2890', 'rs:rock_lobster', 'Rock lobster', 2, 150, 2859, 2861],
] as const)('%s', (_name, rock, crab, name, near, hitpoints, blow, springsUp) => {
    const ROCK = { x: 3222, y: 3224 };
    // West of its south-west tile, a tile further off than it notices anybody
    const OFF = { x: ROCK.x - near - 1, y: ROCK.y };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let npc: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${npc.position.x},${npc.position.y}`;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 911 });
        const all = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
        scene.placePlayer({ at: OFF, skills: all, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(ROCK);
        npc = (await scene.spawnNpc(rock, ROCK, 'SOUTH', { respawn: false })) as Npc;
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lies still while nobody is near enough, and cannot be attacked', async () => {
        await time.advance(12);
        expect([npc.key, at()]).toEqual([rock, `${ROCK.x},${ROCK.y}`]);
        expect(isStruckBeside(self(), npc, 'magic')).toBe(false);
        const seen = (await player.look(6)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
        expect((await player.menuFor(seen.ref)).options).not.toContain('Attack');
    }, 120_000);

    it('wakes for a player of any level who comes near, and strikes the tick after', async () => {
        await player.walkTo(ROCK.x - near, ROCK.y);
        const seen: Observation[] = [];
        let woke: number | undefined;
        for (let tick = 0; tick < 12 && woke === undefined; tick++) {
            seen.push(...(await time.advance(1)).observations);
            woke = npc.key === crab ? scene.world.currentTick : undefined;
        }
        expect(woke).toBeDefined();
        const blows = (all: Observation[], animation: number) =>
            all
                .filter(({ type, animation: shown }) => type === 'npc.animation' && Number(shown) === animation)
                .map(({ tick }) => Number(tick));
        if (springsUp) {
            expect(blows(seen, springsUp)).toEqual([woke]);
        }
        const after = (await time.advance(2)).observations;
        expect(blows(after, blow)[0]).toBe(woke! + 1);
        const view = (await player.look(6)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
        expect(view.name).toBe(name);
        expect(hitpointsOf(npc)).toBe(hitpoints);
        expect(isStruckBeside(self(), npc, 'magic')).toBe(true);
    }, 120_000);

    it('is a rock again on its own tile after a while, whole, though it was hurt', async () => {
        const since = scene.world.currentTick - 2;
        dealDamage(npc, { damage: 5, source: self() });
        await time.advance(2);
        expect(hitpointsOf(npc)).toBe(hitpoints - 5);
        self().teleport(
            self()
                .position.copy()
                .setX(ROCK.x - 40),
        );
        await time.advance(since + AWAKE_TICKS - 1 - scene.world.currentTick);
        expect(npc.key).toBe(crab);
        await time.advance(1);
        expect([npc.key, at(), hitpointsOf(npc)]).toEqual([rock, `${ROCK.x},${ROCK.y}`, hitpoints]);
        expect(combatStateOf(npc).target).toBeNull();
    }, 240_000);
});

describe('a rock crab', () => {
    const ROCK = { x: 3222, y: 3224 };
    const BESIDE = { x: ROCK.x - 1, y: ROCK.y };

    let scene: Scene;
    let time: Lockstep;
    let npc: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const begin = async (seed: number): Promise<void> => {
        scene = await Scene.create({ seed });
        scene.placePlayer({ at: BESIDE, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(ROCK);
        npc = (await scene.spawnNpc('rs:rocks', ROCK, 'SOUTH', { respawn: true })) as Npc;
        ({ time } = await scene.begin());
    };
    const waking = async (ticks: number): Promise<number | undefined> => {
        for (let tick = 0; tick < ticks && npc.key !== 'rs:rock_crab'; tick++) {
            await time.advance(1);
        }
        return npc.key === 'rs:rock_crab' ? scene.world.currentTick : undefined;
    };

    afterEach(async () => {
        await scene.destroy();
    });

    it('lies down in the middle of a fight, ends it for both, and wakes for the player when they come back from elsewhere', async () => {
        await begin(912);
        const woke = (await waking(5))!;
        expect(woke).toBeDefined();
        await time.advance(woke + AWAKE_TICKS - 6 - scene.world.currentTick);
        npc.skills.setLevel('hitpoints', 40);
        startCombat(self(), npc, playerStrategy(self()));
        await time.advance(5);
        expect([combatStateOf(self()).target, combatStateOf(npc).target]).toEqual([npc, self()]);
        await time.advance(1);
        expect([npc.key, hitpointsOf(npc)]).toEqual(['rs:rocks', 50]);
        expect([self(), npc].map(actor => combatStateOf(actor).target === null)).toEqual([true, true]);
        // Ten minutes beside it, and it is used to them: for a stranger it would wake again
        expect(await waking(5)).toBeUndefined();
        self().teleport(
            self()
                .position.copy()
                .setX(BESIDE.x - 60),
        );
        await time.advance(2);
        self().teleport(
            self()
                .position.copy()
                .setX(BESIDE.x + 60),
        );
        await time.advance(2);
        self().teleport(self().position.copy().setX(BESIDE.x));
        expect(await waking(5)).toBeDefined();
    }, 240_000);

    it('lies still for one it has got used to', async () => {
        await begin(913);
        npc.teleport(npc.position.copy().setX(ROCK.x + 5));
        await time.advance(TOLERANCE_TICKS);
        npc.teleport(npc.position.copy().setX(ROCK.x));
        expect(await waking(10)).toBeUndefined();
    }, 240_000);

    it('comes back as a rock after it dies', async () => {
        await begin(914);
        await waking(5);
        dealDamage(npc, { damage: 50, source: self() });
        await time.advance(8);
        expect(npc.exists).toBe(false);
        self().teleport(
            self()
                .position.copy()
                .setX(ROCK.x - 8),
        );
        await time.advance(findNpc('rs:rocks')!.respawnTime! + 6);
        const back = scene.truth().npcs.filter(({ position }) => position.x === ROCK.x && position.y === ROCK.y);
        expect(back.map(({ key }) => key)).toEqual(['rs:rocks']);
    }, 120_000);
});

/** North of Rellekka and under Waterbirth more than one may set upon a player (data/config/combat-areas.json). */
describe('on the shore north of Rellekka', () => {
    it('two rocks beside the player both wake, and both fight them', async () => {
        const scene = await Scene.create({ seed: 915 });
        try {
            const between = { x: 2707, y: 3718 };
            scene.placePlayer({ at: between, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
            scene.removeNpcsInView(between);
            const rocks = [
                await scene.spawnNpc('rs:rocks', { x: between.x - 1, y: between.y }, 'SOUTH', { respawn: false }),
                await scene.spawnNpc('rs:rocks:1268', { x: between.x + 1, y: between.y }, 'SOUTH', { respawn: false }),
            ] as Npc[];
            const { time } = await scene.begin();
            const player = scene.world.findPlayer(scene.username)!;
            await time.advance(5);
            expect(rocks.map(({ key }) => key)).toEqual(['rs:rock_crab', 'rs:rock_crab:1267']);
            expect(rocks.map(npc => combatStateOf(npc).target === player)).toEqual([true, true]);
            expect(inMultiwayArea(player.position)).toBe(true);
        } finally {
            await scene.destroy();
        }
    }, 120_000);
});

/** An attack that spreads strikes only what the player could attack: not a rock, nor a Slayer monster beyond their level. */
describe.each([
    ['an Ice Barrage', { cast: true, weapon: 4675, animation: 1979, away: 3, passedOver: 'rs:rocks' }],
    ["the rune thrownaxe's Chain-hit", { cast: false, weapon: 805, animation: 1068, away: 3, passedOver: 'rs:rocks' }],
    ["the dragon two-handed sword's Powerstab", { cast: false, weapon: 7158, animation: 3157, away: 1, passedOver: 'rs:banshee' }],
])('%s', (_name, { cast, weapon, animation, away, passedOver }) => {
    // Barbarian Village's multi-way ground
    const FIELD = { x: 3080, y: 3424 };
    const ICE_BARRAGE = `widget:${(193 << 16) | 35}`;
    const MAGIC_TAB = 6;

    it('strikes the knight beside its target, and passes over what may not be attacked', async () => {
        const scene = await Scene.create({ seed: 916 });
        try {
            scene.placePlayer({
                at: FIELD,
                skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, ranged: 99, magic: 99 },
                equipment: { main_hand: weapon === 805 ? { itemId: weapon, amount: 20 } : weapon },
                inventory: [
                    { itemId: 560, amount: 50 },
                    { itemId: 565, amount: 50 },
                    { itemId: 555, amount: 50 },
                ],
                settings: { autoRetaliateEnabled: false },
            });
            scene.removeNpcsInView(FIELD);
            const put = async (key: string, x: number, y: number) =>
                (await scene.spawnNpc(key, { x: FIELD.x + x, y: FIELD.y + y }, 'WEST', { respawn: false })) as Npc;
            const target = await put('rs:black_knight', away, 0);
            const beside = away > 1 ? await put('rs:black_knight', away + 1, 1) : await put('rs:black_knight', 0, 1);
            const spared = away > 1 ? await put(passedOver, away + 1, 0) : await put(passedOver, 0, -2);
            const sparedAt = spared.position.copy();
            for (const npc of [target, beside, spared]) {
                npc.movementRadius = 0;
            }
            const { player, time } = await scene.begin();
            const self = scene.world.findPlayer(scene.username)!;
            if (cast) {
                setSpellbook(self, 'ancient');
                await player.openTab(MAGIC_TAB);
            } else {
                setSpecialArmed(self, true);
            }
            await time.advance(1);
            if (cast) {
                await player.click(ICE_BARRAGE);
            }
            await player.click(`npc:${target.worldIndex}`, cast ? 'Cast' : 'Attack');
            const seen = (await time.advance(9)).observations;
            expect(seen.some(({ type, id }) => type === 'self.animation' && id === animation)).toBe(true);
            const struck = new Set(seen.filter(({ type }) => type === 'npc.hit').map(({ index }) => index));
            expect(spared.position.equals(sparedAt)).toBe(true);
            // Beside whom the sword reaches, that is: a banshee is two tiles wide
            expect(away > 1 || withinMeleeReach(self, spared)).toBe(true);
            expect([target, beside, spared].map(npc => struck.has(npc.worldIndex))).toEqual([true, true, false]);
        } finally {
            await scene.destroy();
        }
    }, 120_000);
});
