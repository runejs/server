import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * Goblin Diplomacy by its films (CZ0g7pr1-9g, 7 October 2006, and FVdWI8uTVH8, 25 May 2007) and tip.it's guide of 29 July 2006, where
 * goblin-diplomacy.scene does not go: Wyson's woad leaves, Aggie's words, and all three goblin mails made ready before the quest.
 */
describe('Goblin Diplomacy as it was', () => {
    const QUEST = 'rs:goblin_diplomacy';
    const WYSON = 'rs:wyson_the_gardener';
    const AGGIE = 'rs:aggie';
    const BENTNOZE = 'rs:general_bentnoze:4493';
    const NOT_FAT = "No, he doesn't look fat.";
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const stage = () => q.me().getQuest(QUEST).progress;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1747, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3027, y: 3378 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Uses one thing in the pack on another, and gives what the chatbox says of it. */
    const mixes = async (key: string, onKey: string): Promise<string[]> => {
        await q.clicksItem(key, 'Use');
        await time.advance(1);
        const target = `item:${q.me().inventory.findIndex(onKey)}`;
        const { option } = (await player.menuFor(target)).menu.find(row => row.option.startsWith('Use'))!;
        await player.click(target, option);
        return q.told(3);
    };
    /** Talks to a general, and reads on through what is staged after it. */
    const toTheGeneral = async (choices: string[]): Promise<string> => {
        const said = [await q.talksTo(BENTNOZE, [NOT_FAT, ...choices])];
        for (let round = 0; round < 200 && q.me().lock.has('cutscene'); round++) {
            said.push(await talkThrough(player, time, [], 4));
            if (q.me().interfaceState.hasModalOpen()) {
                q.me().interfaceState.closeAllSlots();
                await time.advance(1);
            }
        }
        await time.advance(2);
        return said.join(' ');
    };

    it('11: Wyson sells a pair of woad leaves for 20 coins', async () => {
        q.give({ 'rs:coins': 35 });
        const said = await q.talksTo(WYSON, ['Yes please, I need woad leaves.', 'How about 20 coins?']);
        for (const line of [
            "I'm the head gardener around here. If you're looking for woad leaves, or if you need help with owt, I'm yer man.",
            'What would you like to say?',
            "Sorry, but I'm not interested.",
            'How much are you willing to pay?',
            'How about 5 coins?',
            'How about 10 coins?',
            'How about 15 coins?',
        ]) {
            expect(said).toContain(line);
        }
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain('Wyson gives you a pair of woad leaves.');
        expect([q.held('rs:coins'), q.held('rs:woad_leaf')]).toEqual([15, 2]);
    }, 180_000);

    it('6 to 10: what Aggie may be asked, her price, and what she says to one without the things', async () => {
        await q.goTo({ x: 3087, y: 3260 });
        const without = await q.talksTo(AGGIE, [
            'Can you make dyes for me please?',
            'What do you need to make red dye?',
            "I don't think I have all the ingredients yet.",
        ]);
        for (const line of [
            'What can I help you with?',
            'What could you make for me?',
            'Cool, do you turn people into frogs?',
            "You mad old witch, you can't help me.",
            'Where do I get redberries?',
        ]) {
            expect(without).toContain(line);
        }
        q.give({ 'rs:redberries': 3, 'rs:onion': 2 });
        for (const [colour, handed] of [
            ['red', 'berries'],
            ['yellow', 'onions'],
            ['blue', 'woad leaves'],
        ]) {
            const said = await q.talksTo(AGGIE, [
                'Can you make dyes for me please?',
                `What do you need to make ${colour} dye?`,
                `Okay, make me some ${colour} dye please.`,
            ]);
            expect(said).toContain(`You hand the ${handed} and payment to Aggie. Aggie produces a ${colour} bottle and hands it to you.`);
        }
        expect(q.held('rs:coins')).toBe(0);
        expect(['red', 'yellow', 'blue'].map(colour => q.held(`rs:${colour}_dye`))).toEqual([1, 1, 1]);
    }, 600_000);

    it('12, 13 and 17: the dyes and the mails are made ready before the generals are met', async () => {
        q.give({ 'rs:goblin_mail': 3 });
        expect(await mixes('rs:red_dye', 'rs:yellow_dye')).toContain('You mix the two dyes and make an orange one.');
        expect(await mixes('rs:orange_dye', 'rs:goblin_mail')).toContain('You dye the goblin armour orange.');
        expect(await mixes('rs:blue_dye', 'rs:goblin_mail')).toContain('You dye the goblin armour blue.');
        expect(stage()).toBe(0);
    }, 180_000);

    it('14 to 19: and they are taken one after another, with nothing to fetch', async () => {
        await q.goTo({ x: 2958, y: 3513 });
        await toTheGeneral(['Do you want me to pick an armour colour for you?', 'What about a different colour?']);
        expect(stage()).toBe(3);
        const orange = await toTheGeneral(['I have some orange armour here.']);
        expect(orange).toContain("No I don't like that much.");
        expect(orange).toContain('We need darker colour, like blue.');
        const blue = await toTheGeneral(['I have some blue armour here.']);
        expect(blue).toContain('That not right. Not goblin colour at all.');
        expect(blue).toContain('I thought that was the armour you were changing from. Never mind, anything is worth a try.');
        const brown = await toTheGeneral(['I have some brown armour here.']);
        expect(brown).toContain('Thank you for sorting out our argument. Take this gold bar as reward!');
        expect(q.me().getQuest(QUEST).complete).toBe(true);
        expect(q.me().getQuestPoints()).toBe(5);
        expect(q.held('rs:gold_bar')).toBe(1);
    }, 900_000);
});
