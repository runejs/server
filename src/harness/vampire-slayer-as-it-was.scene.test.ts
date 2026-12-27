import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * Vampire Slayer by a film of 30 September 2006 (JmlR1NcDkGI), where vampire-slayer.scene does not go: the garlic, the beer, and Dr
 * Harlow's words to one who has none and to one who has.
 */
describe('Vampire Slayer as it was', () => {
    const HARLOW = 'rs:dr_harlow';
    const CUPBOARD_AT = { x: 3096, y: 3269 };
    const [SHUT, OPEN] = [2612, 2613];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const toHarlow = () => {
        const { x, y, level } = q.near(HARLOW).position;
        return q.goTo({ x, y, level });
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1778, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3097, y: 3270, level: 1 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("2: the cupboard upstairs in Morgan's house has garlic", async () => {
        await q.clicks(SHUT, CUPBOARD_AT, 'Open');
        expect(await q.told(4)).toContain('You open the cupboard.');
        await q.clicks(OPEN, CUPBOARD_AT, 'Search');
        expect(await q.told(4)).toContain('The cupboard contains garlic. You take a clove.');
        expect(q.held('rs:garlic')).toBe(1);
    }, 180_000);

    it('4: Dr Harlow wants a drink, and the player has none', async () => {
        q.me().setQuestProgress('rs:vampire_slayer', 1);
        await q.goTo({ x: 3222, y: 3398 });
        await toHarlow();
        const asked = await q.talksTo(HARLOW, ['Morgan needs your help!']);
        expect(asked).toContain('Buy me a drrink pleassh...');
        expect(asked).toContain("No, you've had enough.");
        await toHarlow();
        expect(await q.talksTo(HARLOW)).toContain("I'll just go and buy one.");
    }, 300_000);

    it('3: the bartender of the Blue Moon Inn sells a beer for 2 coins', async () => {
        q.give({ 'rs:coins': 2 });
        const said = await q.talksTo('rs:blue_moon_inn_bartender', ['A glass of your finest ale please.']);
        expect(said).toContain('What can I do yer for?');
        expect(said).toContain("No problemo. That'll be 2 coins.");
        await time.advance(2);
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain('You buy a pint of beer.');
        expect([q.held('rs:coins'), q.held('rs:beer')]).toEqual([0, 1]);
    }, 180_000);

    it('5 to 7: with a beer he tells how to kill vampires', async () => {
        await toHarlow();
        const said = await q.talksTo(HARLOW);
        for (const line of [
            'Here you go.',
            'You give a beer to Dr Harlow.',
            'Cheersh matey...',
            'So tell me how to kill vampires then.',
            'Dr Harlow appears to sober up slightly.',
            'Dr Harlow hands you a stake.',
            "You'll need a hammer as well, to drive it in properly, your everyday general store hammer will do.",
            'always liked garlic, you should try his house.',
        ]) {
            expect(said).toContain(line);
        }
        expect([q.held('rs:beer'), q.held('rs:stake')]).toEqual([0, 1]);
    }, 180_000);

    it('6: he gives no other to one whose stake is in the bank', async () => {
        const bank = q.me().bank;
        q.me().inventory.clear();
        bank.add('rs:stake');
        q.give({ 'rs:beer': 1 });
        await toHarlow();
        const said = await q.talksTo(HARLOW);
        expect(said).toContain("I'd give you a stake but you've already got one stored somewhere.");
        expect(said).not.toContain('Dr Harlow hands you a stake.');
        expect([q.held('rs:beer'), q.held('rs:stake'), bank.amount('rs:stake')]).toEqual([0, 0, 1]);
        bank.clear();
    }, 180_000);
});
