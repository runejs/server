import { Skill } from '@engine/world/actor/skills';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Ernest the Chicken by the guides of 2006 (tip.it, 23 July; the RuneScape wiki, 21 November), where ernest-the-chicken.scene does not
 * go: whom the skeleton in the closet sets upon, and that one can take the rubber tube and run.
 */
describe('Ernest the Chicken as it was', () => {
    const SKELETON = 'rs:skeleton:3291';
    const DOOR = { id: 131, x: 3107, y: 3367 };
    const BEFORE_THE_CLOSET = { x: 3106, y: 3367 };
    const FIGHTING = [Skill.ATTACK, Skill.STRENGTH, Skill.DEFENCE, Skill.HITPOINTS];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1746, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BEFORE_THE_CLOSET, skills: { hitpoints: 30 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const setsUpon = (): boolean => combatStateOf(q.near(SKELETON)).target === q.me();
    const inside = (): boolean => q.me().position.x > DOOR.x;
    const throughTheDoor = async (inwards: boolean): Promise<void> => {
        await q.clicks(DOOR.id, DOOR, 'Open');
        await q.until(() => inside() === inwards, 15);
        expect(inside()).toBe(inwards);
    };

    it('10 and 11: the skeleton, of level 22, sets upon a low level, who takes the tube and runs', async () => {
        q.give({ 'rs:key': 1 });
        expect(q.near(SKELETON).combatLevel).toBe(22);
        expect(q.me().skills.getCombatLevel()).toBeLessThan(44);
        await throughTheDoor(true);
        await q.until(setsUpon, 15);
        expect(setsUpon()).toBe(true);
        const { ref } = (await player.look(8)).groundItems.find(({ name }) => name === 'Rubber tube')!;
        await clickInView(player, time, ref, 'Take');
        await q.until(() => q.held('rs:rubber_tube') === 1);
        expect(q.held('rs:rubber_tube')).toBe(1);
        await throughTheDoor(false);
    }, 180_000);

    it('11: and leaves a high level alone', async () => {
        FIGHTING.forEach(skill => q.me().skills.setLevel(skill, 99));
        await q.goTo({ x: 3095, y: 3367 });
        // It has forgotten who was there
        await q.until(() => !setsUpon(), 60);
        await q.goTo(BEFORE_THE_CLOSET);
        await throughTheDoor(true);
        for (let tick = 0; tick < 30; tick++) {
            await time.advance(1);
            expect(setsUpon()).toBe(false);
        }
    }, 180_000);
});
