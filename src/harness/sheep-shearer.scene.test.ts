import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Sheep Shearer played through the client: Fred's start as recording 1718 has it, five balls of wool handed in, a
 * relog, The Thing (the penguin in a sheep's coat) sheared at and told to Fred, and the last fifteen balls for the pay:
 * 60 coins and 150 Crafting experience.
 */
describe('Sheep Shearer', () => {
    const SEED = 59;
    /** In Fred's farmhouse yard, beside him. */
    const BESIDE_FRED = { x: 3190, y: 3272 };
    /** Fred's sheep field, east of the farmhouse. */
    const IN_THE_FIELD = { x: 3200, y: 3268 };
    const QUEST = 'rs:sheep_shearer';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const balls = () => server().inventory.findAll(id('rs:ball_of_wool')).length;
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));

    const talkToFred = async (choices: string[] = []): Promise<string> => {
        const fred = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Fred the Farmer')!;
        await player.click(fred.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_FRED, inventory: [id('rs:shears'), ...Array(5).fill(id('rs:ball_of_wool'))] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    describe('starting it', () => {
        let said: string;

        beforeAll(async () => {
            said = await talkToFred([
                "I'm looking for a quest.",
                'What do you mean, The Thing?',
                'Yes okay. I can do that.',
                'Of course!',
                "I'm something of an expert actually!",
            ]);
        }, 120_000);

        it('tells of the sheep, the twenty balls and The Thing', () => {
            expect(said).toContain('Bring me 20 balls of wool.');
            expect(said).toContain("That's why we call it The Thing, 'cos we don't know what it is.");
            expect(said).toContain('Are you going to shear my sheep or what!');
        });

        it('starts the quest when the player agrees, and asks if they can shear and spin', () => {
            expect(said).toContain('Yes, okay. I can do that.');
            expect(said).toContain('Good! Now one more thing, do you actually know how to shear a sheep?');
            expect(said).toContain("I'm not paying you by the hour!");
            expect(stage()).toBe(1);
        });

        it('has the 2009 journal, counting the balls still to collect', async () => {
            const journal = await readJournal(player, time, 'Sheep Shearer');
            expect(journal.text).toContain('I need to collect 15 more balls of wool.');
            expect(journal.clipped).toEqual([]);
            server().interfaceState.closeAllSlots();
            await time.advance(1);
        });
    });

    describe('handing in five balls, then relogging', () => {
        let said: string;

        beforeAll(async () => {
            said = await talkToFred();
            await scene.relog(time);
            await time.advance(2);
        }, 180_000);

        it('takes all five and wants fifteen more', () => {
            expect(said).toContain('You give Fred 5 balls of wool.');
            expect(said).toContain('I need 15 more before I can pay you.');
            expect(balls()).toBe(0);
        });

        it('remembers the five after the relog', () => {
            expect(stage()).toBe(6);
        });
    });

    describe('The Thing', () => {
        let tried: string[];
        let told: string;

        beforeAll(async () => {
            // Out in the open field east of the farmhouse, where the client can see it
            server().teleport(new Position(IN_THE_FIELD.x, IN_THE_FIELD.y));
            const theThing = await scene.world.spawnNpc('rs:spy_penguin_sheep', new Position(IN_THE_FIELD.x + 2, IN_THE_FIELD.y), 'WEST');
            await time.advance(3);
            const seen = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.index === theThing.worldIndex)!;
            await player.click(seen.ref, 'Shear');
            tried = [];
            for (let tick = 0; tick < 6; tick++) {
                tried.push(...messages((await time.advance(1)).observations));
            }
            server().teleport(new Position(BESIDE_FRED.x, BESIDE_FRED.y));
            await time.advance(3);
            told = await talkToFred(["Fred! Fred! I've seen The Thing!"]);
        }, 180_000);

        it('gets away from the shears', () => {
            expect(tried).toContain('The... whatever it is... manages to get away from you!');
        });

        it('gives the player something to tell Fred, who does not believe them', () => {
            expect(told).toContain("Well ... it's just two Penguins; Penguins disguised as a sheep.");
            expect(told).toContain('Have you been out in the sun too long?');
        });
    });

    describe('the last fifteen balls', () => {
        let said: string;
        let scroll: string[];
        let coins: number;
        let craftingBefore: number;

        beforeAll(async () => {
            craftingBefore = server().skills.crafting.exp;
            for (let i = 0; i < 15; i++) {
                server().giveItem(id('rs:ball_of_wool'));
            }
            await time.advance(1);
            said = await talkToFred(["I'm back!"]);
            scroll = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
            coins = server()
                .inventory.items.filter(item => item?.itemId === id('rs:coins'))
                .reduce((sum, item) => sum + item!.amount, 0);
        }, 120_000);

        it('ends with the last of them and Fred paying', () => {
            expect(said).toContain("That's the last of them.");
            expect(said).toContain("I guess I'd better pay you then.");
            expect(balls()).toBe(0);
        });

        it('completes the quest: the scroll, 60 coins and 150 Crafting experience', () => {
            expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
            expect(scroll).toContain('You have completed Sheep Shearer!');
            expect(coins).toBe(60);
            expect(server().skills.crafting.exp - craftingBefore).toBe(150);
        });
    });
});
