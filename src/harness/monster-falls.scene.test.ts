import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How long after the last blow a monster falls, as the player's client has it: one tick, and one more if it was walking (combat/core/death.ts,
 * by 612 recorded deaths). It lies two ticks then, and what it drops is there as it goes. Slayer counts it as it falls, and one that
 * comes back is seen again a tick before its time is up (75 kills and 87 kinds in the same recordings).
 */
describe('a goblin killed', () => {
    const AT = { x: 3236, y: 3226 };
    const GOBLIN = 'rs:goblin';
    /** Recorded gone for 14 ticks 52 times of 59; its time is 15. */
    const HAND = 'rs:crawling_hand';
    const GOBLIN_DEATH = 313;
    const BONES = 526;

    let scene: Scene;
    let time: Lockstep;
    let player: PlayerChannel;
    let look: () => Promise<number[]>;

    const self = () => scene.world.findPlayer(scene.username)!;
    const spawn = (x: number, y: number): Promise<Npc> =>
        scene.world.spawnNpc(GOBLIN, new Position(x, y, 0), 'WEST', 0, null, { respawn: false });
    /** Strikes it dead in the coming tick, with a nought behind that blow or not, and tells how many ticks later it fell and was gone, with its bones. */
    const killed = async (goblin: Npc, noughtBehind = false) => {
        const { worldIndex } = goblin;
        dealDamage(goblin, { damage: hitpointsOf(goblin), source: self() });
        if (noughtBehind) {
            dealDamage(goblin, { damage: 0, source: self() });
        }
        const seen: Observation[] = [];
        let gone = -1;
        let bones = -1;
        for (let tick = 0; tick < 12 && gone < 0; tick++) {
            const now = (await time.advance(1)).observations;
            seen.push(...now);
            gone = goblin.exists ? -1 : tick;
            bones = (await look()).includes(BONES) ? tick : -1;
        }
        const first = seen[0].tick;
        const blow = seen.find(({ type, index, hitpoints }) => type === 'npc.hit' && index === worldIndex && hitpoints === 0)!.tick;
        const fall = seen.find(
            ({ type, index, animation }) => type === 'npc.animation' && index === worldIndex && animation === GOBLIN_DEATH,
        )!;
        return { falls: fall.tick - blow, gone: first + gone - fall.tick, bones: first + bones - fall.tick };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 313 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        ({ time, player } = begun);
        look = async () => (await player.look(12)).groundItems.map(({ id }) => id);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('falls the tick after the blow when it stands still', async () => {
        const goblin = await spawn(AT.x + 1, AT.y);
        await time.advance(4);
        expect(await killed(goblin)).toEqual({ falls: 1, gone: 2, bones: 2 });
    }, 60_000);

    it('falls in the very tick of the blow when another hit lands behind it', async () => {
        const goblin = await spawn(AT.x + 1, AT.y);
        await time.advance(4);
        expect(await killed(goblin, true)).toEqual({ falls: 0, gone: 2, bones: 2 });
    }, 60_000);

    it('falls a tick later still when it was on its way', async () => {
        const goblin = await spawn(AT.x + 9, AT.y);
        await time.advance(1);
        turnOn(goblin, self());
        await time.advance(3);
        // Still coming, a step a tick
        expect(goblin.position.x).toBeLessThan(AT.x + 9);
        expect(goblin.position.x).toBeGreaterThan(AT.x + 2);
        self().savedMetadata.slayerTask = { task: 'goblins', remaining: 1, master: 'turael' };
        const before = self().skills.get(Skill.SLAYER).exp;
        let [struck, credit] = [-1, -1];
        const watching = scene.world.tickComplete.subscribe(() => {
            struck = struck < 0 && hitpointsOf(goblin) === 0 ? scene.world.currentTick : struck;
            credit = credit < 0 && self().skills.get(Skill.SLAYER).exp > before ? scene.world.currentTick : credit;
        });
        expect(await killed(goblin)).toMatchObject({ falls: 2, gone: 2 });
        watching.unsubscribe();
        expect(credit - struck).toBe(2);
    }, 60_000);

    it('is seen again a tick before its time is up', async () => {
        const at = new Position(AT.x + 3, AT.y, 0);
        // On the player's screen, as the recordings have it: the world has it back at the end of the tick before
        const hands = async () =>
            (await player.look(8)).entities.filter(({ type, name }) => type === 'npc' && name === 'Crawling Hand').length;
        const hand = await scene.world.spawnNpc(HAND, at, 'WEST', 0);
        await time.advance(3);
        expect(await hands()).toBe(1);
        dealDamage(hand, { damage: hitpointsOf(hand), source: self() });
        const ticksUntil = async (number: number): Promise<number> => {
            for (let tick = 1; tick <= 40; tick++) {
                await time.advance(1);
                if ((await hands()) === number) {
                    return tick;
                }
            }
            return -1;
        };
        await ticksUntil(0);
        expect(await ticksUntil(1)).toBe(findNpc(HAND)!.respawnTime! - 1);
        scene.world.npcList.find(npc => npc?.key === HAND && npc.position.equals(at))!.despawn();
    }, 60_000);
});
