import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Kalphite Queen in her chamber (kalphite-queen.plugin.ts): her spines and lightning reach a second player beside
 * the one she fights; her first form's death is the change into her second, whole again, attacking thirteen ticks
 * after; her second form's death brings her back in her first.
 */
const PLAYER = { x: 3472, y: 9490, level: 0 };
const BESIDE = { x: 3474, y: 9490, level: 0 };
const queen = (): Npc =>
    activeWorld.npcList.find(npc => npc?.exists && npc.key.startsWith('rs:kalphite_queen') && npc.key !== 'rs:kalphite_queen:1159')!;

describe('the Queen fighting one player, with another beside them', () => {
    let scene: Scene;
    let seen: Observation[];
    let besideLost: number;
    let targetLost: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 557, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({ at: BESIDE, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        const other = activeWorld.playerList.find(
            player => player && player !== me && player.position.level === 0 && player.position.y === BESIDE.y,
        )!;
        for (const player of [me, other]) player.skills.setLevel('hitpoints', 3000);
        turnOn(queen(), me);
        seen = (await time.advance(150)).observations;
        targetLost = 3000 - me.skills.hitpoints.level;
        besideLost = 3000 - other.skills.hitpoints.level;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sends her spines and her lightning', () => {
        const shot = (gfx: number) => seen.some(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === gfx);
        expect(shot(288)).toBe(true);
        expect(shot(280)).toBe(true);
    });

    it('is heard with her claws (574) and with her jaws (563)', () => {
        const heardWith = (animation: number) =>
            seen
                .filter(o => o.type === 'npc.animation' && Number(o.animation) === animation)
                .map(blow =>
                    [574, 563].filter(id => seen.some(o => o.tick === blow.tick && o.type === 'message.PlaySound' && o.soundId === id)),
                );
        expect(heardWith(1185).length).toBeGreaterThan(0);
        expect(heardWith(1185).every(ids => ids.join() === '574')).toBe(true);
        expect(heardWith(1184).length).toBeGreaterThan(0);
        expect(heardWith(1184).every(ids => ids.join() === '563')).toBe(true);
    });

    it('strikes the player beside her target too', () => {
        expect(targetLost).toBeGreaterThan(0);
        expect(besideLost).toBeGreaterThan(0);
    });
});

describe('the Queen brought down', () => {
    let scene: Scene;
    let seen: Observation[];
    let after: { key: string; hitpoints: number };
    let back: string | undefined;
    let dropped: { first: number; second: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 563, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        const her = queen();
        turnOn(her, me);
        await time.advance(2);
        const drops = jest.spyOn(her.instance, 'spawnWorldItem');
        // A blow that empties her first form, as a player's would
        queueHit(her, { source: me, damage: hitpointsOf(her), kind: 'hit', delay: 0 });
        seen = (await time.advance(24)).observations;
        after = { key: her.key, hitpoints: hitpointsOf(her) };
        const first = drops.mock.calls.length;
        // And her second
        queueHit(her, { source: me, damage: hitpointsOf(her), kind: 'hit', delay: 0 });
        await time.advance(70);
        back = queen()?.key;
        dropped = { first, second: drops.mock.calls.length - first };
        drops.mockRestore();
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('dies, cracks open four ticks on and rises in her second form, whole', () => {
        const died = seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1190)!.tick;
        expect(seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1187)!.tick).toBe(died + 4);
        expect(seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1181)!.tick).toBe(died + 4);
        expect(after).toEqual({ key: 'rs:kalphite_queen:1160', hitpoints: 255 });
        // Heard about her: her death (564) as she falls, the crack (552) as the shell opens
        const heard = (sound: number) => seen.find(o => o.type === 'message.PlaySoundAtPosition' && o.soundId === sound)?.tick;
        expect(heard(564)).toBe(died);
        expect(heard(552)).toBe(died + 4);
    });

    it('attacks again thirteen ticks after rising', () => {
        const rose = seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1181)!.tick;
        const next = seen.find(o => o.type === 'npc.animation' && [1177, 1178, 1170, 1250].includes(Number(o.animation)) && o.tick > rose)!;
        expect(next.tick).toBe(rose + 13);
    });

    it('leaves nothing as her first form falls, and something as her second does', () => {
        expect(dropped.first).toBe(0);
        expect(dropped.second).toBeGreaterThan(0);
    });

    it('comes back in her first form after her second dies', () => {
        expect(back).toBe('rs:kalphite_queen');
    });
});
