import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Enter the Abyss by Jagex's manual (2255, 2 November 2006), the RuneScape wiki of 30 November 2006 and 27 June 2007 and a film of the game of
 * August 2007 (2lXKBSii6gk), where its own scenes do not show it: the mage's four choices, the two other wizards, and a small pouch lost.
 */
describe('Enter the Abyss as it was', () => {
    const QUEST = 'rs:enter_the_abyss';
    const MAGE_IN_VARROCK = { x: 3259, y: 3385 };
    /** Who the world has in the temple: the mage, for somebody who has met him in the Wilderness. */
    const TEMPLE_MAGE = 'rs:unnamed_2260';
    /** North of him: the rift he holds open is to his south. */
    const BESIDE_THE_DARK_MAGE = { x: 3039, y: 4835 };
    const DARK_MAGE = 'rs:dark_mage:2262';
    const POUCHES = ['rs:small_pouch', 'rs:medium_pouch', 'rs:large_pouch', 'rs:giant_pouch'];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const inTheMine = (): boolean => {
        const { x, y } = q.me().position;
        return x >= 2880 && x < 2944 && y >= 4800 && y < 4864;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2255, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: MAGE_IN_VARROCK,
            skills: { hitpoints: 99, defence: 99 },
            quests: { 'rs:rune_mysteries': 'complete', [QUEST]: 1 },
        });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('3: what he may be asked in the temple', async () => {
        const said = await q.talksTo(TEMPLE_MAGE, ['Nothing, thanks.']);
        for (const line of [
            'What was it you wanted?',
            "I'd like to buy some runes!",
            'Where do you get your runes from?',
            'All hail Zamorak!',
            'Nothing, thanks.',
        ]) {
            expect(said).toContain(line);
        }
    }, 180_000);

    it('5: Brimstail and Distentor send one to the mine as well as the others, and the third fills the orb', async () => {
        q.me().setQuestProgress(QUEST, 2);
        q.give({ 'rs:scrying_orb:5519': 1 });
        const seen: string[] = [];
        for (const [wizard, at] of [
            ['rs:brimstail', { x: 2409, y: 9816 }],
            ['rs:wizard_distentor', { x: 2594, y: 3088 }],
            ['rs:aubury', { x: 3253, y: 3401 }],
        ] as const) {
            expect(q.held('rs:scrying_orb')).toBe(0);
            await q.goTo(at);
            await clickInView(player, time, `npc:${q.near(wizard).worldIndex}`, 'Teleport');
            seen.push(wizard);
            await q.until(inTheMine, 25);
            expect([seen, inTheMine()]).toEqual([seen, true]);
            await time.advance(1);
        }
        expect([q.held('rs:scrying_orb:5519'), q.held('rs:scrying_orb')]).toEqual([0, 1]);
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain('Your scrying orb has absorbed enough teleport information.');
    }, 400_000);

    it('8: the dark mage has another small pouch for one who has lost theirs, and only for them', async () => {
        q.me().setQuestProgress(QUEST, 'complete');
        // Whatever the experience for it puts on the screen is shut on the way
        await time.advance(2);
        q.me().inventory.clear();
        q.give({ 'rs:abyssal_book': 1 });
        await q.goTo(BESIDE_THE_DARK_MAGE);
        expect(await q.talksTo(DARK_MAGE, ['I need your help with something...', 'Can I have another small pouch?'])).toContain(
            'Here, take it.',
        );
        expect(q.held('rs:small_pouch')).toBe(1);
        const said = await q.talksTo(DARK_MAGE, ['Ok, Sorry.']);
        expect(said).not.toContain('I need your help with something...');
    }, 300_000);

    it('9: no pouch can be sold or traded', () => {
        expect(POUCHES.map(key => findItem(key)!.tradable)).toEqual([false, false, false, false]);
    });
});
