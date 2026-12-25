import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { inArena } from '@plugins/quests/fight-arena/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * Fight Arena by Jagex's manual (1812, 2 November 2006), tip.it (29 August 2006), the RuneScape wiki (4 June 2007) and films of the game of
 * 2007, where its own scenes do not show it: a player of no skill who may say no, the chest searched twice, the door without the armour, how
 * strong each beast is, a General left alive, and the experience.
 */
describe('Fight Arena as it was', () => {
    const QUEST = 'rs:fight_arena';
    const LADY_SERVIL = 'rs:lady_servil';
    const BY_LADY_SERVIL = { x: 2566, y: 3197 };
    const BY_THE_CHEST = { x: 2613, y: 3191 };
    const CHEST = { shut: 75, open: 76, x: 2613, y: 3189 };
    const OUTSIDE_THE_PRISON = { x: 2617, y: 3172 };
    const PRISON_DOOR = { id: 81, x: 2617, y: 3171 };
    const IN_THE_ARENA = { x: 2603, y: 3155 };
    const FREED_SERVILS = 12;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const progress = () => q.me().getQuest(QUEST).progress;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1812, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_LADY_SERVIL });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('1 and 2: anybody may begin, and may say no', async () => {
        const said = await q.talksTo(LADY_SERVIL, ['I hope you can, good luck.']);
        expect(said).toContain("Hi there, looks like you're in some trouble.");
        expect(progress()).toBe(0);
        expect(await q.talksTo(LADY_SERVIL, ['Can I help you?'])).toContain("I'll try my best to return your family.");
        expect(progress()).toBe(1);
    }, 240_000);

    it('5: the prison is shut to one who does not look like a guard', async () => {
        await q.goTo(OUTSIDE_THE_PRISON);
        await q.clicks(PRISON_DOOR.id, PRISON_DOOR, 'Open');
        await time.advance(10);
        expect(q.me().position.y).toBeGreaterThanOrEqual(OUTSIDE_THE_PRISON.y);
    }, 180_000);

    it('4: the chest is opened, searched, and has nothing the second time', async () => {
        await q.goTo(BY_THE_CHEST);
        await q.clicks(CHEST.shut, CHEST, 'Open');
        expect(await q.told(8)).toContain('You open the chest.');
        await q.clicks(CHEST.open, CHEST, 'Search');
        await q.until(() => q.held('rs:khazard_armour') > 0, 10);
        q.me().interfaceState.closeAllSlots();
        await time.advance(1);
        await q.clicks(CHEST.open, CHEST, 'Search');
        await time.advance(8);
        expect([q.held('rs:khazard_helmet'), q.held('rs:khazard_armour')]).toEqual([1, 1]);
    }, 180_000);

    it('12: the ogre is of level 63, the scorpion 44, Bouncer 137 and the General 112 or 113', async () => {
        await q.goTo(IN_THE_ARENA);
        const levels = ['rs:khazard_ogre', 'rs:khazard_scorpion', 'rs:bouncer', 'rs:general_khazard'].map(key => q.near(key).combatLevel);
        expect(levels.slice(0, 3)).toEqual([63, 44, 137]);
        expect([112, 113]).toContain(levels[3]);
    });

    it('16: bones on the ground keep a beast from one who stands behind them', async () => {
        const [skull] = (await player.look(25)).entities
            .filter(({ type, name, at }) => type === 'object' && name === 'Animal skull' && inArena(new Position(at.x, at.y, 0)))
            .map(({ at }) => at);
        expect(skull).toBeDefined();
        await q.goTo({ x: skull.x - 1, y: skull.y });
        expect(q.me().position).toMatchObject({ x: skull.x - 1, y: skull.y });
        const ogre = q.near('rs:khazard_ogre');
        ogre.teleport(new Position(skull.x + 1, skull.y, 0));
        turnOn(ogre, q.me());
        await time.advance(10);
        expect(combatStateOf(ogre).target).toBe(q.me());
        expect(q.me().skills.hitpoints.level).toBe(q.me().skills.hitpoints.levelForExp);
        expect(ogre.position).toMatchObject({ x: skull.x + 1, y: skull.y });
        await q.goTo(BY_LADY_SERVIL);
    }, 180_000);

    it('14 and 17: one who leaves the General alive has the quest all the same, with all its experience', async () => {
        q.me().setQuestProgress(QUEST, FREED_SERVILS);
        q.me().inventory.clear();
        const { attack, thieving } = q.me().skills;
        const before = [attack.exp, thieving.exp];
        await q.goTo(BY_LADY_SERVIL);
        await q.talksTo(LADY_SERVIL);
        await time.advance(3);
        expect(progress()).toBe('complete');
        expect([attack.exp - before[0], thieving.exp - before[1]]).toEqual([12_175, 2_175]);
        expect([q.held('rs:coins'), q.me().getQuestPoints()]).toEqual([1000, 2]);
    }, 240_000);
});
