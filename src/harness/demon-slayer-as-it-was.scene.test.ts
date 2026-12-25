import { areaContains } from '@engine/world/map/area';
import { STONE_CIRCLE } from '@plugins/quests/demon-slayer/stone-circle';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * Demon Slayer by the guides of 2006 and 2007 (tip.it, 3 September 2006; the RuneScape wiki's Delrith, 22 June 2007), where
 * demon-slayer.scene does not go: the key washed down with a jug, the stone circle after the quest, and another Silverlight.
 */
describe('Demon Slayer as it was', () => {
    const QUEST = 'rs:demon_slayer';
    const PRYSIN = 'rs:sir_prysin';
    const SILVERLIGHT = 'rs:silverlight';
    const DRAIN = 'object:2843@3225,3495';
    const BY_PRYSIN = { x: 3204, y: 3472 };
    const ASKS_FOR_ANOTHER = [
        "Yes, although I'm afraid I've lost Silverlight.",
        'Is there any chance of me borrowing it again?',
        "Okay, I'll pay.",
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1743, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3226, y: 3496 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('4: a jug of water does for the drain as a bucket does', async () => {
        q.me().setQuestProgress(QUEST, 2);
        q.give({ 'rs:jug_of_water': 1 });
        await q.uses('rs:jug_of_water', DRAIN);
        expect(await q.told(5)).toContain('You pour the liquid down the drain.');
        expect(await talkThrough(player, time)).toContain("I think I've washed the key down into the sewer.");
        expect([q.held('rs:jug_of_water'), q.held('rs:jug')]).toEqual([0, 1]);
    }, 180_000);

    it('12: Delrith comes no more once he has been beaten', async () => {
        q.me().setQuestProgress(QUEST, 'complete');
        await time.advance(2);
        q.me().interfaceState.closeAllSlots();
        q.give({ [SILVERLIGHT]: 1 });
        await q.goTo({ x: 3229, y: 3380 });
        await player.walkTo(3229, 3372);
        await time.advance(15);
        expect(areaContains(STONE_CIRCLE, q.me().position)).toBe(true);
        expect(q.me().instance).toBe(scene.world.globalInstance);
        const about = (await player.look(12)).entities.filter(({ type }) => type === 'npc').map(({ name }) => name);
        expect(about).not.toContain('Delrith');
        expect(about).not.toContain('Denath');
    }, 180_000);

    it('14: Sir Prysin sells another Silverlight for 500 coins, and not for less', async () => {
        q.me().inventory.clear();
        q.give({ 'rs:coins': 499 });
        await q.goTo(BY_PRYSIN);
        const poor = await q.talksTo(PRYSIN, ASKS_FOR_ANOTHER);
        expect(poor).toContain('it will cost you 500 gold pieces.');
        expect(poor).toContain("You don't even have enough money.");
        expect([q.held(SILVERLIGHT), q.held('rs:coins')]).toEqual([0, 499]);
        q.give({ 'rs:coins': 1 });
        await q.talksTo(PRYSIN, ASKS_FOR_ANOTHER);
        expect([q.held(SILVERLIGHT), q.held('rs:coins')]).toEqual([1, 0]);
    }, 300_000);
});
