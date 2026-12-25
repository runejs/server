import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Witch's Potion by its films of July 2007 (8djJf4x1UK4 and pzAHsFZuV8I) and the guides of 2006 (tip.it, 5 May; the RuneScape wiki,
 * 14 October), where witchs-potion.scene does not go: Hetty's questions, and each of the four things got as a player gets it.
 */
describe("Witch's Potion as it was", () => {
    const HETTY = 'rs:hetty';
    const RAT = 'rs:rat:2682';
    const HETTYS_HOUSE = { x: 2968, y: 3205 };
    const BY_THE_RATS = { x: 2956, y: 3204 };
    const BY_BETTY = { x: 3013, y: 3259 };
    const ONION_AT = { x: 2952, y: 3251 };
    const RANGE = 'object:9682@2970,3209';
    /** The shop interface's own (300), its container 75. */
    const SHELVES = (300 << 16) + 75;
    const stage = () => q.me().getQuest('rs:witchs_potion').progress;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1779, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: HETTYS_HOUSE, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, prayer: 99 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Kills one of the rats west of Hetty's house, and says whether its tail lies there. */
    const leavesATail = async (): Promise<boolean> => {
        await q.goTo(BY_THE_RATS);
        const rat = q.near(RAT);
        await clickInView(player, time, `npc:${rat.worldIndex}`, 'Attack');
        await q.until(() => !rat.exists, 60);
        expect(rat.exists).toBe(false);
        await time.advance(2);
        return q.lies('rs:rats_tail');
    };

    /** Where a thing stands on the open shop's shelves, found by pointing along them. */
    const inTheShop = async (name: string): Promise<{ x: number; y: number }> => {
        const shelves = ((await player.interfaces()).widgets.screen ?? []).find(({ id }) => id === SHELVES)!;
        for (let y = shelves.y + 16; y < shelves.y + 150; y += 16) {
            for (let x = shelves.x + 16; x < 500; x += 16) {
                const { menu } = await player.menuAt(x, y);
                if (menu.some(({ option, target }) => option === 'Buy 1' && target.includes(name))) {
                    return { x, y };
                }
            }
        }
        throw new Error(`No ${name} on the shelves.`);
    };

    it('6: a rat has no tail to leave before it', async () => {
        expect(await leavesATail()).toBe(false);
    }, 180_000);

    it('1 to 5: Hetty asks for nothing first, and may be refused', async () => {
        await q.goTo(HETTYS_HOUSE);
        const refused = await q.talksTo(HETTY, ['I am in search of a quest.', 'No I have my principles and honour.']);
        for (const line of [
            'What could you want with an old woman like me?',
            "I've heard that you are a witch.",
            'Maybe I can think of something for you.',
            'Would you like to become more proficient in the dark arts?',
        ]) {
            expect(refused).toContain(line);
        }
        expect(stage()).toBe(0);
        const said = await q.talksTo(HETTY, ['I am in search of a quest.', 'Yes help me become one with my darker side.']);
        for (const line of [
            "Ok I'm going to make a potion to help bring out your darker self.",
            'You will need certain ingredients.',
            'What do I need?',
            "You need an eye of newt, a rat's tail, an onion... Oh and a piece of burnt meat.",
        ]) {
            expect(said).toContain(line);
        }
        expect(stage()).toBe(50);
    }, 300_000);

    it('6: a rat has one now, and no second for a player who has it', async () => {
        expect(await leavesATail()).toBe(true);
        const { ref } = (await player.look(6)).groundItems.find(({ name }) => name === "Rat's tail")!;
        await clickInView(player, time, ref, 'Take');
        await q.until(() => q.held('rs:rats_tail') === 1);
        expect(q.held('rs:rats_tail')).toBe(1);
        expect(await leavesATail()).toBe(false);
    }, 300_000);

    it("7: an eye of newt is bought in Betty's shop in Port Sarim", async () => {
        q.give({ 'rs:coins': 10 });
        await q.goTo(BY_BETTY);
        await clickInView(player, time, `npc:${q.near('rs:betty').worldIndex}`, 'Trade');
        await q.until(() => q.me().interfaceState.screenWidget !== null);
        await time.advance(1);
        const { widgets } = await player.interfaces();
        expect((widgets.screen ?? []).map(({ text }) => text)).toContain("Betty's Magic Emporium");
        const at = await inTheShop('Eye of newt');
        await player.menuPick(at.x, at.y, 'Buy 1');
        await time.advance(3);
        expect([q.held('rs:eye_of_newt'), q.held('rs:coins')]).toEqual([1, 7]);
        q.me().interfaceState.closeAllSlots();
    }, 180_000);

    it('8: an onion is picked in the field north of Rimmington', async () => {
        await q.goTo({ x: ONION_AT.x, y: ONION_AT.y - 1 });
        await q.clicks(3366, ONION_AT, 'Pick');
        await q.until(() => q.held('rs:onion') === 1);
        expect(q.held('rs:onion')).toBe(1);
    }, 180_000);

    it('9: meat that is cooked already burns on the range', async () => {
        q.give({ 'rs:cooked_meat': 1 });
        await q.goTo({ x: 2969, y: 3210 });
        await q.uses('rs:cooked_meat', RANGE);
        await q.until(() => q.held('rs:burnt_meat') === 1);
        expect([q.held('rs:cooked_meat'), q.held('rs:burnt_meat')]).toEqual([0, 1]);
    }, 180_000);

    it('10 to 12: what was gathered makes the potion', async () => {
        await q.goTo(HETTYS_HOUSE);
        const said = await q.talksTo(HETTY);
        expect(said).toContain('So have you found the things for the potion?');
        expect(said).toContain('Hetty closes her eyes and begins to chant.');
        expect(said).toContain('Ok, now drink from the cauldron.');
        const before = q.me().skills.magic.exp;
        await q.clicks(2024, { x: 2967, y: 3205 }, 'Drink From');
        expect(await talkThrough(player, time)).toContain(
            'You drink from the cauldron, it tastes horrible! You feel yourself imbued with power.',
        );
        await time.advance(2);
        expect(q.me().getQuest('rs:witchs_potion').complete).toBe(true);
        expect(q.me().getQuestPoints()).toBe(1);
        expect(q.me().skills.magic.exp - before).toBe(325);
    }, 300_000);
});
