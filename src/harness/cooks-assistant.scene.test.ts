import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';

/**
 * Cook's Assistant played through the client: the Cook's start (the options and lines of the 2006 rework, as
 * recording 1718 has them), one ingredient handed in, a relog, the rest handed in, the quest scroll, and the Cook's
 * talk once the quest is done (OSRS wiki, Transcript:Cook (Lumbridge)).
 */
describe("Cook's Assistant", () => {
    const SEED = 53;
    /** Beside the Cook, in Lumbridge Castle's kitchen. */
    const IN_THE_KITCHEN = { x: 3209, y: 3214 };
    const QUEST = 'rs:cooks_assistant';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;

    const talkToCook = async (choices: string[] = []): Promise<string> => {
        const cook = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Cook')!;
        await player.click(cook.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: IN_THE_KITCHEN, inventory: [id('rs:bucket_of_milk')] });
        ({ player, time } = await scene.begin());
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    describe('starting it', () => {
        let said: string;

        beforeAll(async () => {
            said = await talkToCook([
                "What's wrong?",
                "I'm always happy to help a cook in distress.",
                'Where do I find some flour?',
                'How about milk?',
                'And eggs? Where are they found?',
                "I've got all the information I need. Thanks.",
            ]);
        }, 120_000);

        it('offers the four 2006 options, the cake one worded as it is spoken', () => {
            expect(said).toContain('What am I to do?');
            expect(said).toContain("You're a cook, why don't you bake me a cake?");
            expect(said).toContain('Nice hat!');
        });

        it('has the player agree and the Cook name the ingredients', () => {
            expect(said).toContain("Yes, I'll help you.");
            expect(said).toContain(
                "Oh thank you, thank you. I need milk, an egg and flour. I'd be very grateful if you can get them for me.",
            );
            expect(server().getQuest(QUEST).progress).toBe(50);
        });

        it('hears of the pot and the bucket to bring for the flour and the milk', () => {
            expect(said).toContain('Make sure you take a pot with you for the flour though,');
            expect(said).toContain("You'll need an empty bucket for the milk itself.");
        });

        it('asks where the ingredients are, the way out of the menu reading otherwise once something has been asked', () => {
            expect(said).toContain('So where do I find these ingredients then?');
            const [first, later] = ['Actually, I know where to find this stuff.', "I've got all the information I need. Thanks."];
            expect(said).toContain(first);
            expect(said.indexOf(later)).toBeGreaterThan(said.indexOf('There is a Mill fairly close'));
            expect(said).toContain('But any chicken should lay eggs.');
        });
    });

    describe('handing in the milk, then relogging', () => {
        let handed: string;
        let back: string;

        beforeAll(async () => {
            handed = await talkToCook();
            back = await talkToCook();
            await scene.relog(time);
            await time.advance(2);
        }, 180_000);

        it('is thanked, told what is missing, and not thanked again for coming back with nothing', () => {
            expect(handed).toContain('Thanks for the ingredients you have got so far');
            expect(handed).toContain('You still need to get: A pot of flour. An egg.');
            expect(back).toContain('How are you getting on with finding the ingredients?');
            expect(back).toContain("I'll get right on it.");
            expect(back).not.toContain('Thanks for the ingredients');
            expect(back).not.toContain('You still need to get');
        });

        it('keeps the milk as given', () => {
            expect(server().getQuest(QUEST).metadata.givenMilk).toBe(true);
            expect(server().hasItemInInventory(id('rs:bucket_of_milk'))).toBe(false);
        });
    });

    describe('handing in the rest', () => {
        let said: string;
        let scroll: string[];
        let handed: Heard[];

        beforeAll(async () => {
            server().giveItem(id('rs:pot_of_flour'));
            server().giveItem(id('rs:egg'));
            await time.advance(1);
            heard.splice(0);
            said = await talkToCook();
            handed = heard.splice(0);
            scroll = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
        }, 120_000);

        it('is heard only as its scroll opens: lBk4UFWyPFU (25 February 2013), OSRS recording 1718', () => {
            expect(handed.map(({ id }) => id)).toEqual([152]);
        });

        it('ends as the 2006 Cook ends it', () => {
            expect(said).toContain("You've brought me everything I need! I am saved! Thank you!");
            expect(said).toContain("Maybe, but I won't be holding my breath.");
        });

        it('completes the quest with its scroll', () => {
            expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
            expect(scroll).toContain("You have completed the Cook's Assistant Quest!");
            expect(scroll).toContain('300 Cooking XP');
        });
    });

    describe('talking to the Cook afterwards', () => {
        let said: string;

        beforeAll(async () => {
            // The reward's Cooking experience brings level-up messages, clicked through first
            server().interfaceState.closeAllSlots();
            await talkThrough(player, time, [], 30);
            said = await talkToCook(['Can I use your range?']);
        }, 120_000);

        it('asks after the adventuring, and lets them use the Cook-o-matic 100', () => {
            expect(said).toContain('How is the adventuring going, my friend?');
            expect(said).toContain('I keep on dying.');
            expect(said).toContain('Its called the Cook-o-matic 100.');
            expect(said).toContain("Well, that's what the salesman told us anyway...");
        });
    });
});
