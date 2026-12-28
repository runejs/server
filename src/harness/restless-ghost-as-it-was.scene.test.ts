import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * The Restless Ghost as three films show it between its scripted sequences, on foot: QX-ieoyDXh4 (15 October 2005), 7_wYkNHq8rs (12 December
 * 2006) and 0gnD-YXAF3U (3 November 2007), with tip.it's walkthrough and the RuneScape wiki of 1 October 2006. The ghost's coming and going
 * and its release are in restless-ghost.scene.
 */
describe('The Restless Ghost, as it was', () => {
    const QUEST = 'rs:the_restless_ghost';
    const AMULET = 'rs:ghostspeak_amulet';
    const SKELETON = 459;
    const BEHIND_URHNEYS_DOOR = { x: 3147, y: 3174 };
    const TOWER_LADDER = { x: 3104, y: 3162 };

    let scene: Scene;
    let walker: Walker;

    const stage = () => walker.me.getQuest(QUEST).progress;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 44, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        // No skill is asked for, but the skeleton is fought here
        scene.placePlayer({
            at: { x: 3236, y: 3218 },
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 40 },
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is sent by Father Aereck, whose question is answered with an 'Ok'", async () => {
        await walker.go(3243, 3207, 1);
        const said = await walker.talk('Father Aereck', ["I'm looking for a quest!", 'Ok, let me help then.']);
        expect(said.slice(0, 6)).toEqual([
            'Father Aereck Welcome to the church of holy Saradomin.',
            "Who's Saradomin? | Nice place you've got here. | I'm looking for a quest!",
            "Harness I'm looking for a quest.",
            "Father Aereck That's lucky, I need someone to do a quest for me.",
            "Ok, let me help then. | Sorry, I don't have time right now.",
            'Harness Ok, let me help then.',
        ]);
        expect(stage()).toBe(1);
    }, 180_000);

    it('gets the amulet from Father Urhney', async () => {
        await walker.go(BEHIND_URHNEYS_DOOR.x, BEHIND_URHNEYS_DOOR.y);
        const said = await walker.talk('Father Urhney', [
            'Father Aereck sent me to talk to you.',
            'You mean he gets himself into lots of problems?',
        ]);
        expect(said.slice(0, 5)).toEqual([
            "Father Urhney Go away! I'm meditating!",
            "Well, that's friendly. | Father Aereck sent me to talk to you. | I've come to repossess your house.",
            'Harness Father Aereck sent me to talk to you.',
            "Father Urhney I suppose I'd better talk to you then. What problems has he got himself into this time?",
            "He's got a ghost haunting his graveyard. | You mean he gets himself into lots of problems?",
        ]);
        expect(said).toContain('Father Urhney hands you an amulet.');
        expect(said[said.length - 1]).toBe("Harness Thank you. I'll give it a try!");
        expect(walker.count(AMULET)).toBe(1);
    }, 300_000);

    it('is told off for asking for another while it is carried, or lies in the bank', async () => {
        const askAgain = ["I've lost the Amulet of Ghostspeak."];
        expect((await walker.talk('Father Urhney', askAgain)).at(-1)).toContain("I can see you've got it with you!");
        walker.me.removeFirstItem(AMULET);
        walker.me.bank.add(AMULET);
        expect((await walker.talk('Father Urhney', askAgain)).at(-1)).toContain('Has it even occurred to you to look in your bank?');
        expect(walker.count(AMULET)).toBe(0);
        walker.me.bank.clear();
        walker.me.giveItem(AMULET);
    }, 180_000);

    it('gets another for one that is dropped, and may end with two', async () => {
        await walker.item(AMULET, 'Drop');
        await walker.outcome();
        expect(walker.count(AMULET)).toBe(0);
        await walker.talk('Father Urhney', ["I've lost the Amulet of Ghostspeak."]);
        expect(walker.count(AMULET)).toBe(1);
        await walker.take(AMULET);
        expect(walker.count(AMULET)).toBe(2);
    }, 180_000);

    it('opens the coffin for the ghost to come, and does not understand him without the amulet on', async () => {
        await walker.go(3250, 3195);
        expect(await walker.seen('Restless ghost', 'npc')).toBeUndefined();
        await walker.use('Coffin', 'Open');
        expect(walker.chat).toContain('You open the coffin.');
        const said = await walker.talk('Restless ghost', ["Sorry, I don't speak ghost."]);
        expect(said[0]).toBe('Harness Hello ghost, how are you?');
        expect(said).toContain("Sorry, I don't speak ghost. | Ooh... THAT'S interesting. | Any hints where I can find some treasure?");
        expect(stage()).toBe(2);
    }, 300_000);

    it('understands him with it on', async () => {
        await walker.item(AMULET, 'Wear');
        await walker.step(2);
        const said = await walker.talk('Restless ghost', ['Wow, this amulet works!', "Yes, ok. Do you know why you're a ghost?"]);
        expect(said.slice(0, 6)).toEqual([
            'Harness Hello ghost, how are you?',
            'Restless ghost Not very good actually.',
            "Harness What's the problem then?",
            'Restless ghost Did you just understand what I said???',
            "Yep, now tell me what the problem is. | No, you sound like you're speaking nonsense to me. | Wow, this amulet works!",
            'Harness Wow, this amulet works!',
        ]);
        expect(said).toContain(
            'Restless ghost I think it was one of the warlocks who lives in the big tower by the sea south-west from here.',
        );
        expect(stage()).toBe(3);
    }, 180_000);

    it("finds the skull on the altar in the tower's cellar, and leaves the skeleton's bones", async () => {
        await walker.go(3105, 3162, 1);
        await walker.climb('Climb-down', TOWER_LADDER);
        await walker.go(3120, 9567, 1);
        await walker.use('Altar', 'Search', { quiet: 2 });
        expect(walker.count('rs:ghosts_skull')).toBe(1);
        await walker.fight(SKELETON);
        await walker.take('rs:bones');
    }, 420_000);

    it('has to open the coffin before the skull goes in, and keeps the amulet', async () => {
        await walker.go(3104, 9576, 1);
        await walker.climb('Climb-up');
        await walker.go(3250, 3195);
        if (await walker.seen('Coffin', 'object', { option: 'Close' })) {
            await walker.use('Coffin', 'Close');
            expect(walker.chat).toContain('You close the coffin.');
        }
        expect(await walker.useOn('rs:ghosts_skull', 'Coffin', 'object')).toEqual(['Maybe I should open it first.']);
        const before = { points: walker.me.getQuestPoints(), prayer: walker.me.skills.prayer.exp };
        await walker.use('Coffin', 'Open');
        await walker.useOn('rs:ghosts_skull', 'Coffin', 'object', { quiet: 12 });
        expect(walker.chat).toContain('You put the skull in the coffin.');
        expect(walker.me.getQuest(QUEST).complete).toBe(true);
        expect(await walker.screen()).toContain('You have completed the Restless Ghost Quest!');
        expect([walker.me.getQuestPoints() - before.points, walker.me.skills.prayer.exp - before.prayer]).toEqual([1, 1125]);
        expect(walker.me.isItemEquipped(AMULET)).toBe(true);
    }, 420_000);
});
