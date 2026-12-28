import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, rememberAttack } from '@plugins/combat/core/combat-state';
import { WHOLE_AFTER } from '@plugins/world/fremennik/dagannoth-eggs.plugin';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Two that bring something else upon whoever comes near: Waterbirth's eggs, out of which a dagannoth spawn hatches
 * (world/fremennik/dagannoth-eggs.plugin.ts), and the spiders of the Haunted Woods, who bring a vampire
 * (world/morytania/haunted-woods-spiders.plugin.ts). Both as recorded in OSRS.
 */
/** On open ground: with a bush on one side of the player and the spider on the other, the vampire waits on his corner for as long as nobody moves. */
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
        it('brings the vampire down beside them, who strikes the tick after, or as he has stepped off a corner, and follows them till they are away', async () => {
            self().teleport(off(2));
            const seen: Observation[] = [];
            for (let tick = 0; tick < 5 && named('rs:vampire:1220').length === 0; tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            const landed = scene.world.currentTick;
            const [vampire] = named('rs:vampire:1220');
            const from = ({ position }: Npc) => {
                const { x, y } = self().position;
                return [Math.abs(position.x - x), Math.abs(position.y - y)];
            };
            expect(Math.max(...from(vampire))).toBe(1);
            expect(heard(seen)).toContain(885);
            // From a corner he has a step to take first
            let beside = 0;
            for (let tick = 0; tick < 12 && !beside; tick++) {
                seen.push(...(await time.advance(1)).observations);
                const [dx, dy] = from(vampire);
                beside = dx + dy === 1 ? scene.world.currentTick : 0;
            }
            const shown = seen.filter(({ type, index }) => type === 'npc.animation' && index === vampire.worldIndex);
            expect(shown.map(({ tick }) => tick)).toEqual([landed, beside]);
            expect(shown[0].animation).toBe(1265);
            // Its claws, or one time in six its bite (vampires.plugin.ts)
            expect([1264, 1263]).toContain(shown[1].animation);
            expect(npc.interaction.active).toBe(true);
            self().teleport(new Position(AWAY.x, AWAY.y, 0));
            await time.advance(2);
            expect(npc.interaction.active).toBe(false);
        }, 120_000);
    }
});
