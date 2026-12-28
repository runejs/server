import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { COCOONS, bursts } from '@plugins/world/kalphite-lair/cocoons';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { SentToPlayer } from './util/sent';

/**
 * The cocoons near the Kalphite Queen, burst by blows at her (cocoons.plugin.ts), as OSRS's recording 96 has it from tick 4018 on: she stands at
 * 3477,9502, and those at 3472,9508, 3486,9498, 3482,9502 and 3486,9506 open one after another, eight ticks apart.
 */
const HER_PLACE = { x: 3477, y: 9502 };
const IN_TURN = ['3472,9508', '3486,9498', '3482,9502', '3486,9506'];
const [OPENS, CLOSES, HATCHES, CRACK] = [1174, 1175, 1188, 556];
const WORKER = 'rs:kalphite_worker:1156';

describe('a blow at the Kalphite Queen that sets off the cocoons', () => {
    let scene: Scene;
    let sent: SentToPlayer;
    let blowAt: number;
    let seen: Observation[];
    let where: Record<number, string[]>;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 556, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 3479, y: 9500 },
            skills: { hitpoints: 99, defence: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ time } = await scene.begin());
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        const her = scene.world.npcList.find(npc => npc?.key === 'rs:kalphite_queen')!;
        her.teleport(new Position(HER_PLACE.x, HER_PLACE.y, 0));
        her.freeze(1000);
        await time.advance(3);
        sent = new SentToPlayer(me, scene.world);
        const opened = () => sent.locs.some(({ anim }) => anim === OPENS);
        seen = [];
        // A blow a tick, none of which hurts her: one in twenty does it
        for (let blows = 0; blows < 150 && !opened(); blows++) {
            blowAt = time.tick;
            queueHit(her, { source: me, damage: 0, kind: 'miss', delay: 0 });
            seen.push(...(await time.advance(1)).observations);
        }
        where = {};
        for (let tick = 0; tick < 34; tick++) {
            where[time.tick] = scene.world.npcList
                .filter(npc => npc?.exists && npc.key === WORKER && npc.position.y > 9490)
                .map(({ position }) => `${position.x},${position.y}`);
            seen.push(...(await time.advance(1)).observations);
        }
    }, 400_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const ofCocoons = (animation: number) =>
        sent.locs.filter(({ id, anim }) => id === 3833 && anim === animation).map(({ tick, x, y }) => ({ tick, at: `${x},${y}` }));

    it('has those within nine tiles of her open in their turn, the first a tick after the blow', () => {
        const opened = ofCocoons(OPENS);
        const [{ tick: first }] = opened;
        expect(opened).toEqual(IN_TURN.map((at, place) => ({ tick: first + 8 * place, at })));
        expect(first - blowAt).toBeLessThanOrEqual(2);
        expect(ofCocoons(CLOSES).slice(0, 4)).toEqual(IN_TURN.map((at, place) => ({ tick: first + 8 * place + 4, at })));
    });

    it('is heard, and seen to hatch a worker that comes out two tiles before it', () => {
        const [{ tick: first }] = ofCocoons(OPENS);
        const heard = seen.filter(({ type, soundId }) => type === 'message.PlaySoundAtPosition' && Number(soundId) === CRACK);
        expect(heard).toHaveLength(4);
        expect(seen.filter(({ type, animation }) => type === 'npc.animation' && Number(animation) === HATCHES)).toHaveLength(4);
        // 96 t4019: the one that opens to the east
        expect([first + 1, first + 2].flatMap(tick => where[tick] ?? [])).toContain('3474,9508');
    });

    it('has every worker, of all thirteen, come out where it can walk up to a player', async () => {
        const { instance } = scene.world.findPlayer(scene.username)!;
        const stands = () => scene.world.npcList.filter(npc => npc?.exists && npc.key === WORKER);
        const outcomes: string[] = [];
        for (const cocoon of COCOONS) {
            const before = new Set(stands());
            void bursts(instance, cocoon);
            await time.advance(3);
            const worker = stands().find(npc => !before.has(npc))!;
            const { x, y } = worker.position;
            const steps = [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
            ].filter(([dx, dy]) => worker.pathfinding.canMoveTo(worker.position, new Position(x + dx, y + dy, 0)));
            outcomes.push(`${cocoon.x},${cocoon.y}: ${Math.max(Math.abs(x - cocoon.x), Math.abs(y - cocoon.y)) >= 2} ${steps.length > 1}`);
            worker.despawn();
        }
        expect(outcomes).toEqual(COCOONS.map(({ x, y }) => `${x},${y}: true true`));
    }, 120_000);
});

describe('two players in her chamber as the cocoons burst', () => {
    let scene: Scene;
    let time: Lockstep;
    /** One who fights her, and one who has only walked in, by the cocoon that opens to the east. */
    const FIGHTER = { x: 3479, y: 9500 };
    const PASSER_BY = { x: 3477, y: 9509 };
    const fighter = () => scene.world.findPlayer(scene.username)!;
    const passerBy = () => scene.world.findPlayer(scene.secondUsername)!;
    const queen = () => scene.world.npcList.find(npc => npc?.key.startsWith('rs:kalphite_queen') && npc.key !== 'rs:kalphite_queen:1159')!;
    const worker = () => scene.world.npcList.find(npc => npc?.exists && npc.key === WORKER && targetOf(npc) === passerBy());
    const targetOf = (npc: Npc) => combatStateOf(npc).target;
    const [EASTWARD] = COCOONS.filter(({ x, y }) => x === 3472 && y === 9508);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 557, leaveOutNpcSpawns: [] });
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: FIGHTER, skills: { hitpoints: 99, defence: 40 }, settings });
        scene.placeSecondPlayer({ at: PASSER_BY, skills: { hitpoints: 99, defence: 40 }, settings });
        ({ time } = await scene.begin());
        for (const player of [fighter(), passerBy()]) {
            player.skills.setLevel('hitpoints', 5000);
        }
        queen().teleport(new Position(HER_PLACE.x, HER_PLACE.y - 6, 0));
        queen().freeze(1000);
        turnOn(queen(), fighter());
        await time.advance(3);
        void bursts(fighter().instance, EASTWARD);
        for (let tick = 0; tick < 25 && !worker(); tick++) {
            await time.advance(1);
        }
    }, 400_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the worker go for whoever is near it, though they have done nothing', async () => {
        expect(worker()).toBeDefined();
        const told = jest.spyOn(passerBy().actionPipeline, 'call');
        await time.advance(40);
        // Whether a blow hurts is the dice', and ten may miss: that it strikes is asked, every fourth tick
        const blows = told.mock.calls.filter(([type, blow]) => type === 'combat_hit' && (blow as CombatHitAction).source === worker());
        told.mockRestore();
        expect(blows.length).toBeGreaterThanOrEqual(9);
    });

    it('leaves the worker at it while the Queen changes, who has a new number then', async () => {
        const [fights, number] = [worker()!, queen().worldIndex];
        queueHit(queen(), { source: fighter(), damage: hitpointsOf(queen()), kind: 'hit', delay: 0 });
        await time.advance(14);
        expect(queen().key).toBe('rs:kalphite_queen:1160');
        expect(queen().worldIndex).not.toBe(number);
        expect([fights.exists, targetOf(fights)]).toEqual([true, passerBy()]);
        expect(scene.world.npcList[fights.worldIndex]).toBe(fights);
    });

    it('leaves it there when she falls for good', async () => {
        const fights = worker()!;
        await time.advance(16);
        queueHit(queen(), { source: fighter(), damage: hitpointsOf(queen()), kind: 'hit', delay: 0 });
        await time.advance(12);
        expect(queen()?.exists ?? false).toBe(false);
        expect(fights.exists).toBe(true);
    });
});
