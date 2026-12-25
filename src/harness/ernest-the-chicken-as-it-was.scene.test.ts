import { gameId } from '@engine/config/item-keys';
import { Skill } from '@engine/world/actor/skills';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Ernest the Chicken by the guides of 2006 (tip.it, 23 July; the RuneScape wiki, 21 November), where ernest-the-chicken.scene does not
 * go: what lies about in the manor, whom the skeleton in the closet sets upon, and that one can take the rubber tube and run.
 */
describe('Ernest the Chicken as it was', () => {
    const SKELETON = 'rs:skeleton:3291';
    const DOOR = { id: 131, x: 3107, y: 3367 };
    const TUBE_AT = { x: 3111, y: 3367 };
    const BEFORE_THE_CLOSET = { x: 3106, y: 3367 };
    const LEVEL_99 = 13_034_431;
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

    /** In by the door and up to where the tube lies, in the skeleton's sight. */
    const toTheTube = async (): Promise<void> => {
        await throughTheDoor(true);
        await player.walkTo(TUBE_AT.x, TUBE_AT.y);
        await q.until(() => q.me().position.x === TUBE_AT.x, 10);
        // Beside it if the skeleton stands on it
        expect(q.me().position.x).toBeGreaterThanOrEqual(TUBE_AT.x - 1);
    };

    it.each([
        ['4: fish food, a floor up', 'rs:fish_food', { x: 3108, y: 3356, level: 1 }],
        ["5: poison, by the witch's room in the north-west", 'rs:poison', { x: 3097, y: 3366, level: 0 }],
        ['8: a spade, by the back door', 'rs:spade', { x: 3120, y: 3359, level: 0 }],
    ])(
        '%s',
        async (_what, key, at) => {
            await q.goTo(at);
            const { ref } = (await player.look(3)).groundItems.find(
                item => item.id === gameId(key) && item.at.x === at.x && item.at.y === at.y,
            )!;
            await clickInView(player, time, ref, 'Take');
            await q.until(() => q.held(key) === 1);
            expect(q.held(key)).toBe(1);
        },
        120_000,
    );

    it('11: the skeleton leaves a high level alone', async () => {
        q.give({ 'rs:key': 1 });
        const before = FIGHTING.map(skill => q.me().skills.get(skill).exp);
        FIGHTING.forEach(skill => q.me().skills.setExp(skill, LEVEL_99));
        expect(q.me().skills.getCombatLevel()).toBeGreaterThan(44);
        await q.goTo(BEFORE_THE_CLOSET);
        await toTheTube();
        for (let tick = 0; tick < 30; tick++) {
            await time.advance(1);
            expect(setsUpon()).toBe(false);
        }
        await throughTheDoor(false);
        FIGHTING.forEach((skill, i) => q.me().skills.setExp(skill, before[i]));
    }, 180_000);

    it('10 and 11: the skeleton, of level 22, sets upon a low level, who takes the tube and runs', async () => {
        await q.goTo(BEFORE_THE_CLOSET);
        expect(q.near(SKELETON).combatLevel).toBe(22);
        expect(q.me().skills.getCombatLevel()).toBeLessThan(44);
        await toTheTube();
        await q.until(setsUpon, 30);
        expect(setsUpon()).toBe(true);
        const { ref } = (await player.look(8)).groundItems.find(({ name }) => name === 'Rubber tube')!;
        await clickInView(player, time, ref, 'Take');
        await q.until(() => q.held('rs:rubber_tube') === 1);
        expect(q.held('rs:rubber_tube')).toBe(1);
        await throughTheDoor(false);
    }, 180_000);
});
