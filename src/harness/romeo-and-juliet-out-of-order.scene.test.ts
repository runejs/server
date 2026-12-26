import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { Walker } from './util/walker/walker';

/**
 * Romeo & Juliet by somebody who does it in the wrong order: with a potion and berries before anybody asks for them, the message lost, and
 * had twice, talks walked away from, and both set pieces left by a logout and played again. Nothing is lost for good, nothing is paid for
 * twice, and the quest can always go on. In its right order: romeo-and-juliet.scene and -as-it-was.
 */
describe('Romeo & Juliet, out of order', () => {
    const QUEST = 'rs:romeo_and_juliet';
    const MESSAGE = 'rs:message';
    const POTION = 'rs:cadava_potion';
    const BERRIES = 'rs:cadava_berries';
    const CONTINUE = 'Click here to continue';
    const STAIRS_UP = { x: 3156, y: 3435 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;

    const stage = () => {
        const { complete, progress } = walker.me.getQuest(QUEST);
        return complete ? 'complete' : progress;
    };
    const held = () => ({ message: walker.count(MESSAGE), potion: walker.count(POTION), berries: walker.count(BERRIES) });
    const toRomeo = () => walker.go(3211, 3424, 2);
    const toLawrence = () => walker.go(3254, 3482, 1);
    const toApothecary = () => walker.go(3195, 3403, 1);
    const upToJuliet = async (): Promise<void> => {
        await walker.go(3157, 3434);
        await walker.climb('Climb-up', STAIRS_UP);
        await walker.go(3158, 3427, 1);
    };
    const downFromJuliet = async (): Promise<void> => {
        await walker.go(3155, 3435, 1);
        await walker.climb('Climb-down', STAIRS_UP);
    };
    const inCutscene = () => walker.me.lock.has('cutscene');
    /** Talks to somebody and reads on, until so much has been seen; what is on the screen then stays there. */
    const talksUntil = async (name: string, isFarEnough: (shown: string) => boolean): Promise<void> => {
        const npc = (await player.look(14)).entities.find(seen => seen.type === 'npc' && seen.name === name)!;
        await clickInView(player, time, npc.ref, 'Talk-to');
        const talk = new Conversation(player, time);
        for (let step = 0; step < 150; step++) {
            const shown = await talk.text();
            if (isFarEnough(shown.join(' '))) {
                return;
            }
            if (shown.includes(CONTINUE)) {
                await talk.click(CONTINUE).catch(() => time.advance(1));
            } else {
                await time.advance(1);
            }
        }
        throw new Error(`${name} never got so far.`);
    };
    /** A step to any side, which shuts an open box. */
    const stepsAway = async (): Promise<void> => {
        const { position, pathfinding } = walker.me;
        const to = [
            [0, -1],
            [1, 0],
            [-1, 0],
            [0, 1],
        ]
            .map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level))
            .find(tile => pathfinding.canMoveTo(position, tile))!;
        await player.walkTo(to.x, to.y);
        await walker.step(3);
        expect(await walker.isTalking()).toBe(false);
    };
    const julietIsSeen = async (): Promise<boolean> =>
        (await player.look(14)).entities.some(seen => seen.type === 'npc' && seen.name === 'Juliet');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 47, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3157, y: 3434 },
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 40 },
            settings: { runEnabled: true },
            inventory: [gameId(POTION), gameId(BERRIES)],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has nobody take a potion or berries that nobody asked for', async () => {
        await upToJuliet();
        const said = await walker.talk('Juliet', ['I guess I could look for him for you.']);
        expect(said).toContain('Juliet gives you a message.');
        expect(stage()).toBe(20);
        // She does not see the potion, and Father Lawrence and the Apothecary know of nothing yet
        expect(await walker.talk('Juliet')).toEqual([
            'Harness Hello Juliet!',
            'Juliet Hello there...have you delivered the message to Romeo yet? What news do you have from my loved one?',
            "Harness Oh, sorry, I've not had chance to deliver it yet!",
            "Juliet Oh, that's a shame. I've been waiting so patiently to hear some word from him.",
        ]);
        await downFromJuliet();
        await toLawrence();
        expect((await walker.talk('Father Lawrence'))[0]).toBe('Father Lawrence Oh to be a father in the times of whiskey.');
        await toApothecary();
        expect((await walker.talk('Apothecary', ['Have you got any good potions to give away?'])).slice(0, 2)).toEqual([
            'Apothecary I am the Apothecary.',
            'Apothecary I have potions to brew. Do you need anything specific?',
        ]);
        expect(held()).toEqual({ message: 1, potion: 1, berries: 1 });
        expect(stage()).toBe(20);
    }, 420_000);

    it('has Romeo see through one who has lost the message', async () => {
        await toRomeo();
        await walker.item(MESSAGE, 'Drop');
        await walker.step(2);
        expect(held().message).toBe(0);
        const said = await walker.talk('Romeo');
        expect(said).toContain("Romeo You've lost the message haven't you?");
        expect(said[said.length - 1]).toBe("Harness Yep, haven't got a clue where it is.");
        expect(stage()).toBe(20);
        // It is where they left it
        await walker.take(MESSAGE);
    }, 240_000);

    it('gets another of Juliet, at their feet when the pack is full, and none while one lies in the bank', async () => {
        await upToJuliet();
        const message = { itemId: gameId(MESSAGE), amount: 1 };
        walker.me.removeFirstItem(MESSAGE);
        walker.me.bank.add(message);
        expect(await walker.talk('Juliet')).toContain("Harness Oh, sorry, I've not had chance to deliver it yet!");
        expect(held().message).toBe(0);
        walker.me.bank.remove(walker.me.bank.findIndex(gameId(MESSAGE)));
        while (walker.me.inventory.hasSpace()) {
            walker.me.giveItem('rs:bucket');
        }
        const said = await walker.talk('Juliet');
        expect(said).toContain("Harness Hmmm, that's the thing about messages....they're so easy to misplace...");
        expect(said[said.length - 1]).toBe('Juliet gives you another message.');
        expect(held().message).toBe(0);
        await walker.item('rs:bucket', 'Drop');
        await walker.step(2);
        await walker.take(MESSAGE);
        expect(held().message).toBe(1);
        while (walker.count('rs:bucket') > 0) {
            walker.me.removeFirstItem('rs:bucket');
        }
        // One lost and found again: they have two
        walker.me.giveItem(message);
        await downFromJuliet();
    }, 420_000);

    it('keeps the message when they leave Romeo at his reading, and gives him one of two', async () => {
        await toRomeo();
        await talksUntil('Romeo', shown => shown.includes('Romeo folds the message away.'));
        await stepsAway();
        expect(held().message).toBe(2);
        expect(stage()).toBe(20);
        await walker.talk('Romeo', ['Ok, thanks.']);
        expect(held().message).toBe(1);
        expect(stage()).toBe(30);
        expect(await walker.useOn(MESSAGE, 'Romeo', 'npc')).toEqual([
            "Romeo Why are you waving that around at me as if it's something important?",
        ]);
        expect(held().message).toBe(1);
    }, 300_000);

    it('has Juliet leave the potion where it is until the Apothecary has been asked', async () => {
        await upToJuliet();
        expect((await walker.talk('Juliet'))[0]).toMatch(/^Harness Hi Juliet, I have passed your message on to Romeo/);
        await downFromJuliet();
        await toLawrence();
        await walker.talk('Father Lawrence');
        expect(stage()).toBe(40);
        await upToJuliet();
        expect((await walker.talk('Juliet'))[0]).toMatch(/^Harness Hi Juliet, I've found Father Lawrence and he has a cunning plan/);
        expect(held().potion).toBe(1);
        await downFromJuliet();
        await toApothecary();
        const said = [...(await walker.talk('Apothecary')), ...(await walker.outcome())];
        expect(said).toContain('Harness Conveniently, I have some here.');
        expect(said[said.length - 1]).toBe('The Apothecary gives you a Cadava potion.');
        expect(held()).toEqual({ message: 1, potion: 2, berries: 0 });
        expect(stage()).toBe(50);
    }, 480_000);

    it('has a way back to the potion for one who leaves in the middle of the balcony', async () => {
        await upToJuliet();
        // Out to her through the balcony's door, the one way there: it shuts itself again while they are at the Apothecary's
        await walker.go(3158, 3425);
        await talksUntil('Juliet', shown => inCutscene() && shown.includes('bottoms up'));
        await scene.relog(time);
        await walker.step(3);
        expect(inCutscene()).toBe(false);
        expect(walker.me.instance.instanceId).toBe(scene.world.globalInstance.instanceId);
        expect(walker.at.level).toBe(1);
        expect(held().potion).toBe(2);
        expect(stage()).toBe(50);
        expect(await julietIsSeen()).toBe(true);
        const said = [...(await walker.talk('Juliet')), ...(await walker.outcome())];
        expect(said).toContain('You pass the suspicious potion to Juliet.');
        expect(stage()).toBe(60);
        expect(held().potion).toBe(1);
    }, 420_000);

    it('finds no Juliet to ask once she has drunk it, nor after a new login', async () => {
        expect(await julietIsSeen()).toBe(false);
        await scene.relog(time);
        await walker.step(3);
        expect(stage()).toBe(60);
        expect(await julietIsSeen()).toBe(false);
        expect((await walker.talk('Phillipa'))[0]).toBe('Phillipa Oh, hello again! How was I - do you think I was convincing?');
        await downFromJuliet();
        expect((await walker.talk('Draul Leptoc'))[0]).toMatch(/^Draul Leptoc My poor Juliet/);
        // A potion left over opens nothing again
        await toApothecary();
        expect((await walker.talk('Apothecary', ['Have you got any good potions to give away?']))[0]).toBe(
            'Apothecary I am the Apothecary.',
        );
        expect(held().potion).toBe(1);
        expect(stage()).toBe(60);
    }, 420_000);

    it('goes to the crypt again after leaving it, and is paid once', async () => {
        await toRomeo();
        const points = walker.me.getQuestPoints();
        await talksUntil('Romeo', shown => shown.includes('What potion would that be then?'));
        await stepsAway();
        expect(stage()).toBe(60);
        await talksUntil('Romeo', shown => inCutscene() && shown.includes("I'm Phillipa"));
        await scene.relog(time);
        await walker.step(3);
        expect(inCutscene()).toBe(false);
        expect(walker.me.instance.instanceId).toBe(scene.world.globalInstance.instanceId);
        expect(Math.abs(walker.at.x - 3211) + Math.abs(walker.at.y - 3424)).toBeLessThan(20);
        expect(stage()).toBe(60);
        expect(walker.me.getQuestPoints()).toBe(points);
        const said = [...(await walker.talk('Romeo')), ...(await walker.outcome())];
        expect(said.join(' ')).toContain("Who's Juliet?");
        expect(stage()).toBe('complete');
        expect(walker.me.getQuestPoints()).toBe(points + 5);
        expect(await walker.screen()).toContain('You have completed the Romeo & Juliet Quest!');
        await walker.closeScreen();
        expect(await walker.talk('Romeo')).toEqual([
            'Romeo I heard Juliet had died. Terrible business.',
            'Romeo Her cousin and I are getting on well though. Thanks for your help.',
        ]);
        expect(inCutscene()).toBe(false);
        expect(walker.me.getQuestPoints()).toBe(points + 5);
    }, 480_000);

    it('meets Juliet in her house again, with a potion and a message left over', async () => {
        await upToJuliet();
        expect(await julietIsSeen()).toBe(true);
        expect((await walker.talk('Juliet'))[0]).toBe('Juliet I sat in that cold crypt for ages waiting for Romeo.');
        expect(held()).toEqual({ message: 1, potion: 1, berries: 0 });
        expect(stage()).toBe('complete');
    }, 240_000);
});
