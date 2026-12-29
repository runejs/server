import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, maxHitpointsOf, rememberAttack } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { WHOLE_AFTER } from '@plugins/world/fremennik/dagannoth-eggs.plugin';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Two that bring something else upon whoever comes near: Waterbirth's eggs, out of which a dagannoth spawn hatches
 * (world/fremennik/dagannoth-eggs.plugin.ts), and the spiders of the Haunted Woods, who bring a vampire
 * (world/morytania/haunted-woods-spiders.plugin.ts). Both as recorded in OSRS.
 */
/** On open ground: with a bush on one side of the player and the spider on the other, a vampire waits on his corner for as long as nobody moves. */
const PLACE = { x: 3223, y: 3212 };
const AWAY = { x: 3182, y: 3218 };
const off = (tiles: number) => new Position(PLACE.x - tiles, PLACE.y, 0);

describe.each([
    ['an egg of Waterbirth', 'rs:egg'],
    ['a spider of the Haunted Woods', 'rs:spider:1221'],
])('%s', (_name, key) => {
    let scene: Scene;
    let time: Lockstep;
    let npc: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const named = (wanted: string) => scene.world.npcList.filter(other => other?.exists && other.key === wanted);
    const heard = (seen: Observation[]) => seen.filter(({ type }) => type === 'message.PlaySoundAtPosition').map(({ soundId }) => soundId);

    beforeEach(async () => {
        scene = await Scene.create({ seed: 941 });
        // Of a level neither the spawn's 42 nor the vampire's 72 is half of
        const all = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
        scene.placePlayer({ at: AWAY, skills: all, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(PLACE);
        npc = (await scene.spawnNpc(key, PLACE, 'SOUTH', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        npc.haltRandomMovement();
    }, 180_000);

    afterEach(async () => {
        await scene.destroy();
    });

    it('stirs for a player two tiles off, and not for one three tiles off', async () => {
        const brought = key === 'rs:egg' ? 'rs:dagannoth_spawn' : 'rs:vampire:1220';
        self().teleport(off(3));
        await time.advance(10);
        expect([npc.key, named(brought)]).toEqual([key, []]);
        self().teleport(off(2));
        await time.advance(6);
        expect(named(brought).map(other => combatStateOf(other).target === self())).toEqual([true]);
    }, 120_000);

    if (key === 'rs:egg') {
        it('hatches four ticks after it moves, and is whole again five minutes later', async () => {
            self().teleport(off(2));
            let moved = 0;
            for (let tick = 0; tick < 5 && npc.key !== 'rs:egg:2450'; tick++) {
                await time.advance(1);
                moved = scene.world.currentTick;
            }
            expect(npc.key).toBe('rs:egg:2450');
            await time.advance(3);
            expect([npc.key, named('rs:dagannoth_spawn').length]).toEqual(['rs:egg:2450', 0]);
            await time.advance(1);
            expect([npc.key, named('rs:dagannoth_spawn').length]).toEqual(['rs:egg:2451', 1]);
            const spawn = named('rs:dagannoth_spawn')[0];
            expect([spawn.position.x, spawn.position.y]).toEqual([PLACE.x, PLACE.y]);
            self().teleport(new Position(AWAY.x, AWAY.y, 0));
            await time.advance(moved + 4 + WHOLE_AFTER - 1 - scene.world.currentTick);
            expect(npc.key).toBe('rs:egg:2451');
            await time.advance(1);
            expect([npc.key, named('rs:dagannoth_spawn').length]).toEqual(['rs:egg', 0]);
        }, 240_000);

        /** Till the spawn stands there, with the player on this tile by then. */
        const hatchesWith = async (at: Position): Promise<Npc> => {
            self().teleport(off(2));
            for (let tick = 0; tick < 6 && npc.key !== 'rs:egg:2450'; tick++) {
                await time.advance(1);
            }
            self().teleport(at);
            for (let tick = 0; tick < 6 && named('rs:dagannoth_spawn').length === 0; tick++) {
                await time.advance(1);
            }
            return named('rs:dagannoth_spawn')[0]!;
        };

        it('lets out a spawn that strikes whoever stands beside it, the tick after', async () => {
            const spawn = await hatchesWith(off(1));
            const { observations } = await time.advance(1);
            expect(combatStateOf(spawn).target === self()).toBe(true);
            const shown = observations.filter(({ type, index }) => type === 'npc.animation' && index === spawn.worldIndex);
            expect(shown.map(({ animation }) => animation)).toEqual([1341]);
        }, 120_000);

        it('lets out a spawn that does not go after whoever has run on, and turns to them when they come by again', async () => {
            const spawn = await hatchesWith(new Position(PLACE.x + 10, PLACE.y, 0));
            spawn.haltRandomMovement();
            for (let tick = 0; tick < 15; tick++) {
                await time.advance(1);
                expect([tick, combatStateOf(spawn).target === null]).toEqual([tick, true]);
            }
            // It may have come out with a step to the side, as four of the 24 recorded did
            self().teleport(new Position(spawn.position.x - 3, spawn.position.y, 0));
            await time.advance(2);
            expect(combatStateOf(spawn).target === self()).toBe(true);
        }, 120_000);

        it('lies still while something else is fighting the player', async () => {
            const crab = await scene.world.spawnNpc('rs:rock_crab', off(3), 'EAST', 0, null, { respawn: false });
            for (let tick = 0; tick < 12; tick++) {
                self().teleport(off(2));
                rememberAttack(self(), crab);
                await time.advance(1);
            }
            expect(npc.key).toBe('rs:egg');
        }, 120_000);
    } else {
        const HERE = 'rs:vampire:1220';
        const BITES = 1263;
        const isUnhurt = (): void => void (self().skills.hitpoints.level = 99);
        const from = ({ position }: Npc): number[] => {
            const { x, y } = self().position;
            return [Math.abs(position.x - x), Math.abs(position.y - y)];
        };

        it('brings a vampire down one to three tiles off, who strikes as he stands beside them, and follows them till they are away', async () => {
            self().teleport(off(2));
            const seen: Observation[] = [];
            for (let tick = 0; tick < 5 && named(HERE).length === 0; tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            const landed = scene.world.currentTick;
            const [vampire] = named(HERE);
            const tiles = Math.max(...from(vampire));
            expect([tiles >= 1, tiles <= 3]).toEqual([true, true]);
            expect(heard(seen)).toContain(885);
            let beside = 0;
            let comesFrom = landed;
            for (let tick = 0; tick < 12 && !beside; tick++) {
                seen.push(...(await time.advance(1)).observations);
                const [dx, dy] = from(vampire);
                beside = dx + dy === 1 ? scene.world.currentTick : 0;
                if (dx === 2 && dy === 0 && npc.position.y === vampire.position.y && comesFrom === landed) {
                    // The spider stands between them, and he goes straight at them alone: out of that row, as whoever is hunted would be
                    self().teleport(new Position(PLACE.x - 2, PLACE.y + 1, 0));
                    comesFrom = scene.world.currentTick;
                }
            }
            // A step a tick from the one after, and off a corner one more
            expect(beside - comesFrom).toBeLessThanOrEqual(tiles + 1);
            const shown = seen.filter(({ type, index }) => type === 'npc.animation' && index === vampire.worldIndex);
            expect(shown.map(({ tick }) => tick)).toEqual([landed, beside]);
            expect(shown[0].animation).toBe(1265);
            // Its claws, or one time in six its bite (vampires.plugin.ts)
            expect([1264, BITES]).toContain(shown[1].animation);
            expect(npc.interaction.active).toBe(true);
            self().teleport(new Position(AWAY.x, AWAY.y, 0));
            await time.advance(2);
            expect(npc.interaction.active).toBe(false);
        }, 120_000);

        it('brings another a hundred ticks after the last, slain or not, each soon healed, and gone after a thousand', async () => {
            self().teleport(off(2));
            const came: number[] = [];
            const known = new Set<Npc>();
            /** The second one's hitpoints as each tick ended, from the one after he was struck until he is whole, and the ticks he bit in. */
            const has: { tick: number; hitpoints: number }[] = [];
            const bitten: number[] = [];
            for (let tick = 0; tick < 215; tick++) {
                isUnhurt();
                const { observations } = await time.advance(1);
                const [, second] = known;
                if (second?.exists && has.at(-1)?.hitpoints !== maxHitpointsOf(second)) {
                    has.push({ tick: scene.world.currentTick, hitpoints: hitpointsOf(second) });
                    const bites = observations.filter(
                        ({ type, index, animation }) => type === 'npc.animation' && index === second.worldIndex && animation === BITES,
                    );
                    bitten.push(...bites.map(() => scene.world.currentTick));
                }
                for (const vampire of named(HERE).filter((each): each is Npc => !!each && !known.has(each))) {
                    known.add(vampire);
                    came.push(scene.world.currentTick);
                    if (known.size === 1) {
                        dealDamage(vampire, { damage: 500, source: self(), delay: 10 });
                    } else if (known.size === 2) {
                        dealDamage(vampire, { damage: 25, source: self() });
                    }
                }
            }
            expect(came.slice(1).map((tick, nth) => tick - came[nth])).toEqual([100, 100]);
            // Struck for 25 of his 50, he has one back every five ticks till he is whole, and besides only what a bite gives him
            const rose = has.slice(1).flatMap(({ tick, hitpoints }, i) => (hitpoints > has[i].hitpoints ? [tick] : []));
            const byItself = rose.filter(tick => !bitten.includes(tick));
            expect(has[0].hitpoints).toBeLessThanOrEqual(26);
            expect(byItself.length).toBeGreaterThan(4);
            const everyFifth = has.map(({ tick }) => tick).filter(tick => tick >= byItself[0] && (tick - byItself[0]) % 5 === 0);
            expect(rose).toEqual(expect.arrayContaining(everyFifth));
            expect(byItself.filter(tick => !everyFifth.includes(tick))).toEqual([]);
            self().teleport(new Position(AWAY.x, AWAY.y, 0));
            await time.advance(came[1] + 1000 - 2 - scene.world.currentTick);
            expect(named(HERE)).toHaveLength(2);
            await time.advance(4);
            expect(named(HERE)).toHaveLength(1);
        }, 300_000);
    }
});
