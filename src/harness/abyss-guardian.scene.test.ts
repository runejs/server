import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * How an abyssal guardian opens (world/abyss/guardian.plugin.ts; the OSRS wiki): setting on a player itself it closes in
 * and strikes (2187); struck first, or from afar, it shoots its missile (2186).
 */
/** None sets on the player of its own accord: each case opens its fight itself, once the player is watching. */
setHuntRule('abyss_guardian_scene', npc => npc.key !== 'rs:abyssal_guardian');

const AT = { x: 3222, y: 3218 };
const STRIKE = 2187;
const SHOOT = 2186;

const attacksOf = (seen: Observation[], npc: Npc): number[] =>
    seen
        .filter(o => o.type === 'npc.animation' && o.index === npc.worldIndex && [STRIKE, SHOOT].includes(Number(o.animation)))
        .map(o => Number(o.animation));

/** A guardian so many tiles east of a player who does nothing, `open`ed as given, watched for 24 ticks. */
const fight = async (
    seed: number,
    tiles: number,
    open: (guardian: Npc, scene: Scene) => void,
): Promise<{ scene: Scene; attacks: number[] }> => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
    const guardian = (await scene.spawnNpc('rs:abyssal_guardian', { x: AT.x + tiles, y: AT.y }, 'WEST', { respawn: false })) as Npc;
    const { time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    me.skills.setLevel('hitpoints', 3000);
    open(guardian, scene);
    const seen = (await time.advance(24)).observations;
    return { scene, attacks: attacksOf(seen, guardian) };
};
const strikeIt = (guardian: Npc, scene: Scene) =>
    queueHit(guardian, { source: scene.world.findPlayer(scene.username)!, damage: 1, kind: 'hit', combatType: 'ranged', delay: 0 });

describe.each([
    ['that sets on a player beside it', 1, 'itself', STRIKE],
    ['that sets on a player four tiles away', 4, 'itself', STRIKE],
    ['struck first by a player beside it', 1, 'struck', SHOOT],
    ['struck first by a player four tiles away', 4, 'struck', SHOOT],
] as const)('an abyssal guardian %s', (_name, tiles, opening, expected) => {
    let scene: Scene;
    let attacks: number[];

    beforeAll(async () => {
        ({ scene, attacks } = await fight(613 + tiles, tiles, (guardian, on) =>
            opening === 'struck' ? strikeIt(guardian, on) : turnOn(guardian, on.world.findPlayer(on.username)!),
        ));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(expected === STRIKE ? 'strikes, and never shoots' : 'shoots, and never strikes', () => {
        expect(attacks.length).toBeGreaterThan(2);
        expect(attacks.every(animation => animation === expected)).toBe(true);
    });
});

describe('an abyssal guardian that opened, then struck from afar', () => {
    let scene: Scene;
    let beside: number[];
    let afar: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 619 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const guardian = (await scene.spawnNpc('rs:abyssal_guardian', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        turnOn(guardian, me);
        beside = attacksOf((await time.advance(8)).observations, guardian);
        // Held where it is, with the player now out of its reach and hitting it
        guardian.freeze(20);
        me.teleport(new Position(guardian.position.x - 4, guardian.position.y));
        await time.advance(1);
        strikeIt(guardian, scene);
        afar = attacksOf((await time.advance(8)).observations, guardian);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('strikes beside the player, and shoots at them out there', () => {
        expect(beside.length).toBeGreaterThan(0);
        expect(beside.every(animation => animation === STRIKE)).toBe(true);
        expect(afar).toContain(SHOOT);
        expect(afar).not.toContain(STRIKE);
    });
});
