import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Kalphite Queen in her chamber (kalphite-queen.plugin.ts): her spines and lightning reach a second player beside
 * the one she fights; her first form's death is the change into her second, whole again, attacking fourteen ticks
 * after; her second form's death brings her back in her first.
 */
const PLAYER = { x: 3472, y: 9490, level: 0 };
const BESIDE = { x: 3474, y: 9490, level: 0 };
/** Her second form's number. */
const SECOND_FORM = 1160;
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
        seen = (await time.advance(60)).observations;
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

    it('strikes the player beside her target too', () => {
        expect(targetLost).toBeGreaterThan(0);
        expect(besideLost).toBeGreaterThan(0);
    });
});

describe('the Queen with a player at her feet', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 574, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        const her = queen();
        me.teleport(new Position(her.position.x + 2, her.position.y - 1, her.position.level));
        turnOn(her, me);
        seen = (await time.advance(160)).observations;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['claws', 1185, 574],
        ['jaws', 1184, 563],
    ])('strikes with her %s (%i), heard as %i', (_part, animation, sound) => {
        const blows = seen.filter(o => o.type === 'npc.animation' && Number(o.animation) === animation);
        expect(blows.length).toBeGreaterThan(0);
        const heard = blows.map(({ tick }) =>
            seen
                .filter(o => o.tick === tick && o.type === 'message.PlaySound' && [574, 563].includes(Number(o.soundId)))
                .map(o => o.soundId),
        );
        expect(heard).toEqual(blows.map(() => [sound]));
    });
});

describe('the Queen brought down', () => {
    let scene: Scene;
    let seen: Observation[];
    let after: { key: string; hitpoints: number };
    let back: string | undefined;
    let dropped: { first: number; second: number };
    /** What the client draws her second form doing, on each tick that it was told something of her. */
    const drawn: { told: number; draws: number | null | undefined }[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 563, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        const her = queen();
        turnOn(her, me);
        await time.advance(2);
        const drops = jest.spyOn(her.instance, 'spawnWorldItem');
        // A blow that empties her first form, as a player's would
        queueHit(her, { source: me, damage: hitpointsOf(her), kind: 'hit', delay: 0 });
        seen = [];
        for (let tick = 0; tick < 30; tick++) {
            const { observations } = await time.advance(1);
            seen.push(...observations);
            const told = observations.filter(o => o.type === 'npc.animation' && Number(o.id) === SECOND_FORM).at(-1);
            if (told) {
                const her = (await player.look(12)).entities.find(({ type, id }) => type === 'npc' && id === SECOND_FORM);
                drawn.push({ told: Number(told.animation), draws: her?.animation });
            }
        }
        after = { key: her.key, hitpoints: hitpointsOf(her) };
        const first = drops.mock.calls.length;
        // And her second
        queueHit(her, { source: me, damage: hitpointsOf(her), kind: 'hit', delay: 0 });
        // Her second form's fall and lying, and her time
        await time.advance(findNpc('rs:kalphite_queen')!.respawnTime! + 20);
        back = queen()?.key;
        dropped = { first, second: drops.mock.calls.length - first };
        drops.mockRestore();
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stands four ticks more, dies, cracks open four ticks on and rises in her second form, whole', () => {
        const died = seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1190)!.tick;
        expect(died - seen.find(o => o.type === 'npc.hit' && o.hitpoints === 0)!.tick).toBe(4);
        expect(seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1187)!.tick).toBe(died + 4);
        expect(seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1181)!.tick).toBe(died + 4);
        expect(after).toEqual({ key: 'rs:kalphite_queen:1160', hitpoints: 255 });
        // Heard about her: her death (564) as she falls, the crack (552) as the shell opens
        const heard = (sound: number) => seen.find(o => o.type === 'message.PlaySoundAtPosition' && o.soundId === sound)?.tick;
        expect(heard(564)).toBe(died);
        expect(heard(552)).toBe(died + 4);
    });

    it('is seen to rise and to attack: the death she lies in is over for the client', () => {
        expect(drawn[0]).toEqual({ told: 1181, draws: 1181 });
        expect(drawn.length).toBeGreaterThan(1);
        for (const { told, draws } of drawn) {
            expect(draws).toBe(told);
        }
    });

    it('attacks again fourteen ticks after rising', () => {
        const rose = seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1181)!.tick;
        const next = seen.find(o => o.type === 'npc.animation' && [1177, 1178, 1170, 1250].includes(Number(o.animation)) && o.tick > rose)!;
        expect(next.tick).toBe(rose + 14);
    });

    it('leaves nothing as her first form falls, and something as her second does', () => {
        expect(dropped.first).toBe(0);
        expect(dropped.second).toBeGreaterThan(0);
    });

    it('comes back in her first form after her second dies', () => {
        expect(back).toBe('rs:kalphite_queen');
    });
});

describe('the Queen clicked on as she rises', () => {
    let scene: Scene;
    let rose: number;
    let struck: number[];
    let steps: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 565, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 99, defence: 99, attack: 99 }, settings: { autoRetaliateEnabled: false } });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        const her = queen();
        me.teleport(new Position(her.position.x + 2, her.position.y - 1, her.position.level));
        turnOn(her, me);
        await time.advance(2);
        queueHit(her, { source: me, damage: hitpointsOf(her), kind: 'hit', delay: 0 });
        const seen: Observation[] = [];
        const rising = () => seen.find(o => o.type === 'npc.animation' && Number(o.animation) === 1181)?.tick;
        while (rising() === undefined) seen.push(...(await time.advance(1)).observations);
        rose = rising()!;
        const at = her.position.copy();
        steps = 0;
        // As the players of the recordings did: a click on her every tick until one of them takes
        for (let tick = 1; tick <= 18; tick++) {
            await player.click(`npc:${her.worldIndex}`, 'Attack');
            seen.push(...(await time.advance(1)).observations);
            if (tick < 14 && !her.position.equals(at)) steps++;
        }
        // She throws up her guard (1179) at a blow
        struck = seen.filter(o => o.type === 'npc.animation' && Number(o.animation) === 1179).map(o => o.tick);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cannot be struck before the fourteenth tick, and can be then', () => {
        expect(struck[0]).toBe(rose + 14);
    });

    it('takes no step meanwhile', () => {
        expect(steps).toBe(0);
    });
});

describe('the Queen rising before one who shot her down', () => {
    let scene: Scene;
    let byThemselves: number;
    let clicked: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 566, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: PLAYER,
            skills: { hitpoints: 99, defence: 99, ranged: 99 },
            equipment: {
                main_hand: { itemId: gameId('rs:shortbow'), amount: 1 },
                quiver: { itemId: gameId('rs:iron_arrow'), amount: 200 },
            },
            settings: { autoRetaliateEnabled: false },
        });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        const her = queen();
        const HERS = [280, 288, 289];
        const shots = (seen: Observation[]) =>
            seen.filter(o => o.type === 'message.CreateProjectile' && !HERS.includes(Number(o.gfxId))).length;
        const attack = () => player.click(`npc:${her.worldIndex}`, 'Attack');

        await attack();
        for (let tick = 0; tick < 20 && shots((await time.advance(1)).observations) === 0; tick++);
        queueHit(her, { source: me, damage: hitpointsOf(her), kind: 'hit', delay: 0 });
        while (hitpointsOf(her) > 0) await time.advance(1);
        byThemselves = shots((await time.advance(40)).observations);
        await attack();
        clicked = shots((await time.advance(10)).observations);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is shot at no more until they click on her', () => {
        expect(byThemselves).toBe(0);
        expect(clicked).toBeGreaterThan(0);
    });
});
