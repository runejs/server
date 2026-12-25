import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * Druidic Ritual by what a film of 22 July 2006 (n8RIbXtW5V4) and Jagex's manual (1801) show of it, where druidic-ritual.scene does not:
 * no herb is cleaned before it, and the choices that player saw and did not take.
 */
describe('Druidic Ritual as it was', () => {
    const KAQEMEEX = 'rs:kaqemeex';
    const SANFEW = 'rs:sanfew';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1801, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2924, y: 3483 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('1: a herb is not cleaned before it', async () => {
        q.give({ 'rs:grimy_guam': 1 });
        await time.advance(1);
        await q.clicksItem('rs:grimy_guam', 'Identify');
        await time.advance(3);
        expect(q.held('rs:grimy_guam')).toBe(1);
        expect(q.me().skills.herblore.exp).toBe(0);
        q.me().inventory.clear();
    }, 180_000);

    it('2 and 3: what Kaqemeex may be asked, and what may be answered', async () => {
        const first = await q.talksTo(KAQEMEEX, ["I'm in search of a quest.", "No, that doesn't sound very interesting."]);
        for (const line of [
            'What brings you to our holy monument?',
            'Who are you?',
            'Did you build this?',
            'Ok, I will try and help.',
            'So... is there anything in this for me?',
        ]) {
            expect(first).toContain(line);
        }
        expect(q.me().getQuest('rs:druidic_ritual').progress).toBe(0);
        await q.talksTo(KAQEMEEX, ["I'm in search of a quest.", 'So... is there anything in this for me?', 'Ok, I will try and help.']);
        expect(q.me().getQuest('rs:druidic_ritual').progress).toBe(1);
    }, 300_000);

    it('4 and 5: Sanfew can be left, and asked for no more', async () => {
        await q.goTo({ x: 2897, y: 3428, level: 1 });
        const left = await q.talksTo(SANFEW, ["Actually, I don't need to speak to you."]);
        expect(left).toContain("What can I do for you young 'un?");
        expect(left).toContain("I've been sent to help purify the Varrock stone circle.");
        expect(q.me().getQuest('rs:druidic_ritual').progress).toBe(1);
        const said = await q.talksTo(SANFEW, ["I've been sent to help purify the Varrock stone circle.", "Ok, I'll do that then."]);
        expect(said).toContain('Where can I find this cauldron?');
        expect(q.me().getQuest('rs:druidic_ritual').progress).toBe(2);
    }, 300_000);
});
