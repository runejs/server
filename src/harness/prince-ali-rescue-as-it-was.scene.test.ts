import { gameId } from '@engine/config/item-keys';
import { KeyStatus, Stage, keyStatusOf, setKeyStatus, setStage, stageOf } from '@plugins/quests/prince-ali-rescue/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { type Hands, handsOf } from './util/hands';

/**
 * Prince Ali Rescue held to research/QUESTS-SHOULD-BE-SO.md, list 14, which was made without looking at our code: the rows that no other scene
 * shows, by their numbers there. 1, 4, 5, 8, 10, 14 to 16, 18 and 20 are in prince-ali-rescue.scene.test.ts.
 */
describe('Prince Ali Rescue, as it was', () => {
    const BY_NED = { x: 3099, y: 3257 };
    const BY_LEELA = { x: 3112, y: 3262 };
    const BY_KELI = { x: 3125, y: 3245 };
    const BY_THESSALIA = { x: 3205, y: 3416 };
    const BY_THE_TOLL_GATE = { x: 3266, y: 3227 };
    const PAST_THE_GATE = 3268;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1414, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_LEELA,
            // Keli's jail guards hunt anyone near: this one shrugs them off and does not stop to fight back
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            inventory: [{ itemId: gameId('rs:coins'), amount: 100 }],
            quests: { 'rs:prince_ali_rescue': Stage.spokenOsman },
        });
        ({ player, time } = await scene.begin());
        i = handsOf(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2: Leela says what is needed: a wig, a skirt, something for the skin, and rope', async () => {
        const said = await i.talkTo('Leela', [
            'I must make a disguise. What do you suggest?',
            'I will go and get the rest of the escape equipment.',
        ]);
        for (const line of [
            'You need a wig, maybe made from wool.',
            'a pink skirt',
            "colour the Prince's skin",
            'some rope to tie up Keli',
        ]) {
            expect(said).toContain(line);
        }
    }, 180_000);

    it('3: Ned sells rope for 15 coins to one who has no wool', async () => {
        await i.put(BY_NED);
        const said = await i.talkTo('Ned', ['Yes, I would like some rope.', 'Okay, please sell me some rope.']);
        expect(said).toContain('I can sell you some rope for 15 coins. Or I can be making you some if you gets me 4 balls of wool.');
        expect([await i.has('rs:rope'), await i.has('rs:coins')]).toEqual([1, 85]);
    }, 180_000);

    it("6: the pink skirt is sold in Varrock's clothes shop", async () => {
        await i.put(BY_THESSALIA);
        await i.buys('Thessalia', 'rs:pink_skirt');
        expect(await i.has('rs:pink_skirt')).toBe(1);
    }, 180_000);

    it('9: Keli ends the talk with one who thinks Katrine is tougher', async () => {
        await i.put(BY_KELI);
        const said = await i.talkTo('Lady Keli', ['I have heard a little, but I think Katrine is tougher.']);
        expect(said).toContain('Are you the famous Lady Keli? Leader of the toughest gang of mercenary killers around?');
        expect(said).toContain('I am Keli, you have heard of me then?');
        expect(said).toContain('Now get out of my sight, before I call my guards.');
    }, 180_000);

    it('7: Keli talks at length and shows her key, but lets nobody without clay touch it', async () => {
        const said = await i.talkTo('Lady Keli', [
            'Heard of you? You are famous in RuneScape!',
            'What is your latest plan then?',
            'Can you be sure they will not try to get him out?',
            'Could I see the key please?',
        ]);
        expect(said).toContain('Keli shows you a small key on a strong looking chain.');
        expect(said).not.toContain('Could I touch the key');
    }, 180_000);

    it('Keli says how long she has used a sword as often as she is asked, and offers the same four things each time', async () => {
        const TRAINED = 'You must have trained a lot for this work.';
        const chat = new Conversation(player, time);
        /** Reads on to the next menu, and picks this from it: what was said on the way, and what it offered. A box is clicked once it stands still. */
        const picks = async (choice: string): Promise<{ said: string; offered: string[] }> => {
            const said = new Set<string>();
            for (let tick = 0, last = ''; tick < 60; tick++) {
                const shown = await chat.text();
                const settled = shown.join('|') === last;
                last = shown.join('|');
                const isMenu = shown.includes('Select an Option');
                if (settled && isMenu) {
                    await chat.click(choice);
                    return { said: [...said].join(' '), offered: shown };
                }
                if (!isMenu) {
                    said.add(shown.join(' '));
                }
                if (settled && shown.includes('Click here to continue')) {
                    await chat.click('Click here to continue');
                    last = '';
                } else {
                    await time.advance(1);
                }
            }
            throw new Error(`"${choice}" is never offered; the chatbox shows ${JSON.stringify(await chat.text())}`);
        };
        const SWORD = 'I stabbed three people before I was 6 years old.';
        // aCLYSayRErw (29 November 2007), 3:51
        const four = [
            'Select an Option',
            'What is your latest plan then?',
            TRAINED,
            'I think Katrine is still tougher.',
            'I should not disturb someone as tough as you.',
        ];
        await i.starts('Lady Keli', 'Talk-to');
        await picks('No I have never really heard of you.');
        await picks(TRAINED);
        const first = await picks(TRAINED);
        expect(first).toEqual({ said: expect.stringContaining(SWORD), offered: four });
        const again = await picks('I should not disturb someone as tough as you.');
        expect(again).toEqual({ said: expect.stringContaining(SWORD), offered: four });
        expect(await i.hearOut()).toContain('When you get a little tougher, maybe I will give you a job.');
    }, 180_000);

    it('11, 12: Joe tells of the bar he goes to, and is not drunk of a single beer', async () => {
        expect(await i.talkTo('Joe')).toContain("Can't say, all very secret.");
        setStage(i.self(), Stage.prepFinished);
        const said = await i.talkTo('Joe', [
            'Tell me about the life of a guard.',
            "Hey, chill out, I won't cause you trouble.",
            'So what do you buy with these great wages?',
            "I had better leave, I don't want trouble.",
        ]);
        expect(said).toContain("I can't resist the sight of a really cold beer.");
        await i.give('rs:beer');
        expect(await i.talkTo('Joe', ['I have some beer here, fancy one?'])).toContain('You would need a few to do that.');
        expect([await i.has('rs:beer'), stageOf(i.self())]).toEqual([0, Stage.prepFinished]);
    }, 240_000);

    it('13: Keli is not tied up while Joe is sober', async () => {
        i.chat.splice(0);
        await i.useOn('rs:rope', 'Lady Keli');
        await i.reads('You cannot tie Keli up until you have all equipment and disabled the guard!');
        expect([await i.has('rs:rope'), stageOf(i.self())]).toEqual([1, Stage.prepFinished]);
    }, 180_000);

    it('19: Leela has another key for one who lost it, at a price', async () => {
        setKeyStatus(i.self(), KeyStatus.claimed);
        await i.put(BY_LEELA);
        const before = await i.has('rs:coins');
        expect(await i.talkTo('Leela')).toContain('A new key will cost 15 coins.');
        expect([await i.has('rs:bronze_key'), before - (await i.has('rs:coins'))]).toEqual([1, 15]);
        expect(keyStatusOf(i.self())).toBe(KeyStatus.claimed);
    }, 180_000);

    it('17: goes through the toll gate for free as soon as the prince is out, before Hassan has paid', async () => {
        setStage(i.self(), Stage.saved);
        await i.put(BY_THE_TOLL_GATE);
        const before = await i.has('rs:coins');
        const guard = (await player.look(6)).entities.find(
            seen => seen.type === 'npc' && seen.name === 'Border Guard' && seen.at.x < PAST_THE_GATE,
        )!;
        await player.click(guard.ref, 'Talk-to');
        expect(await i.hearOut([], 60)).toContain('You may pass for free, you are a friend of Al-Kharid.');
        for (let tick = 0; tick < 12 && i.self().position.x < PAST_THE_GATE; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).self.position.x).toBe(PAST_THE_GATE);
        expect(await i.has('rs:coins')).toBe(before);
        expect(i.self().getQuest('rs:prince_ali_rescue').complete).toBe(false);
    }, 180_000);
});
