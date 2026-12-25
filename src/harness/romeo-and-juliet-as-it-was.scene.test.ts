import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * Romeo & Juliet as the films of 2007 show it between its scripted sequences, on foot about Varrock: LoKzbkkwbfM and vvkgo0mo5xA (30 July),
 * VjKTYp7oDaY (12 November), AJU5eVg5Zls (20 November), 2ITKaS_a2Qg (26 November) and 1grrZMIsT88 (24 December), with tip.it's walkthrough
 * of 19 August 2005 and the RuneScape wiki of 12 November 2006. Begun with Juliet, as one may; begun with Romeo, and the set pieces, in
 * romeo-and-juliet.scene.
 */
describe('Romeo & Juliet, as it was', () => {
    const QUEST = 'rs:romeo_and_juliet';
    /** At the foot of the stairs in her father's house, and at their head. */
    const STAIRS_UP = { x: 3156, y: 3435 };
    const BERRY_MENU = 'What do these berries look like? | Where can I get these berries? | How are these berries dangerous? | Ok, thanks.';

    let scene: Scene;
    let walker: Walker;

    const stage = () => walker.me.getQuest(QUEST).progress;
    const upToJuliet = async (): Promise<void> => {
        await walker.go(3157, 3434);
        await walker.climb('Climb-up', STAIRS_UP);
        await walker.go(3158, 3427, 1);
    };
    const downFromJuliet = async (): Promise<void> => {
        await walker.go(3155, 3435, 1);
        await walker.climb('Climb-down', STAIRS_UP);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 43, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        // Strong enough that nobody in the streets of Varrock breaks in upon a talk
        scene.placePlayer({
            at: { x: 3211, y: 3422 },
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 40 },
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('may leave Romeo to it', async () => {
        // He may have come up himself, with the same words
        const said = await walker.talk('Romeo', [
            'Perhaps I could help to find her for you?',
            "Sorry Romeo, I've got better things to do right now but maybe later?",
        ]);
        expect(said[0]).toMatch(/^Romeo .*Juliet/);
        expect(said[1]).toBe("Yes, I have seen her actually! | No sorry, I haven't seen her. | Perhaps I could help to find her for you?");
        expect(said).toContain("Harness What? Surely you mean that 'she is the love of your life and that you long to be with her?'");
        expect(said).toContain("Yes, ok, I'll let her know. | Sorry Romeo, I've got better things to do right now but maybe later?");
        expect(stage()).toBe(0);
    }, 180_000);

    it('is asked by Father Lawrence whether they seek a quest, and is sent to Romeo or to the Blue Moon', async () => {
        await walker.go(3254, 3482, 1);
        expect(await walker.talk('Father Lawrence', ['I am always looking for a quest.'])).toEqual([
            'Father Lawrence Hello adventurer, do you seek a quest?',
            'I am always looking for a quest. | No, I prefer just to kill things. | Can you recommend a good bar?',
            'Harness I am always looking for a quest.',
            'Father Lawrence Well, I see poor Romeo wandering around the square. I think he may need help.',
            'Father Lawrence I was helping him and Juliet to meet, but it became impossible.',
            'Father Lawrence I am sure he can use some help.',
        ]);
        expect(await walker.talk('Father Lawrence', ['No, I prefer just to kill things.'])).toContain(
            "Father Lawrence That's a fine career in these lands. There is more that needs killing every day.",
        );
        expect(await walker.talk('Father Lawrence', ['Can you recommend a good bar?'])).toContain(
            'Father Lawrence And providing you buy one drink an hour they let you stay all night.',
        );
        expect(stage()).toBe(0);
    }, 240_000);

    it('gets past Draul Leptoc, and begins with Juliet as well', async () => {
        await walker.go(3157, 3434);
        expect(await walker.talk('Draul Leptoc')).toEqual([
            'Draul Leptoc What are you doing in my house...why the impertinence...the sheer cheek...how dare you violate my personal lodgings....',
            'Harness I..I was just looking around....',
            "Draul Leptoc Well get out! Get out....this is my house....and don't go near my daughter Juliet...she's grounded in her room to keep her away from that good for nothing Romeo.",
            'Harness Yes....sir....',
        ]);
        await upToJuliet();
        const said = await walker.talk('Juliet', ['I guess I could look for him for you.']);
        expect(said).toContain('Juliet gives you a message.');
        expect(stage()).toBe(20);
        expect(walker.count('rs:message')).toBe(1);
    }, 240_000);

    it('has to tell Romeo of Father Lawrence twice over', async () => {
        await downFromJuliet();
        await walker.go(3211, 3424, 2);
        const said = await walker.talk('Romeo', ['Ok, thanks.']);
        const from = said.indexOf('Romeo folds the message away.');
        expect(from).toBeGreaterThan(-1);
        expect(
            said
                .slice(from)
                .filter(line => /Lawrence/i.test(line))
                .slice(0, 4),
        ).toEqual([
            'Harness What about Father Lawrence?',
            'Harness ...or you could speak to Father Lawrence!',
            'Harness FATHER LAWRENCE!',
            'Romeo Father Lawrence?',
        ]);
        expect(stage()).toBe(30);
    }, 240_000);

    it('is reminded by Father Lawrence of the Apothecary', async () => {
        await walker.go(3254, 3482, 1);
        await walker.talk('Father Lawrence');
        expect(stage()).toBe(40);
        expect(await walker.talk('Father Lawrence')).toEqual([
            'Father Lawrence Ah, have you found the Apothecary yet? Remember, Cadava potion, for Juliet.',
        ]);
    }, 240_000);

    it('asks the Apothecary three things about the berries', async () => {
        await walker.go(3195, 3403, 1);
        const said = await walker.talk('Apothecary', [
            'What do these berries look like?',
            'Where can I get these berries?',
            'How are these berries dangerous?',
            'Ok, thanks.',
        ]);
        expect(said).toContain("Apothecary Cadava potion. It's pretty nasty. And hard to make.");
        const before = said.indexOf(BERRY_MENU);
        expect(said[before - 1]).toBe('Apothecary Bring them here when you have them. But be careful. They are nasty.');
        // Back to them after every answer
        expect(said.filter(line => line === BERRY_MENU)).toHaveLength(4);
        expect(said).toContain(
            "Apothecary They're a nice bright pink colour, with green leaves, stalks are a pale brown colour...you can't miss them. They look pretty tasty, but I wouldn't advise eating them.",
        );
        expect(said).toContain(
            "Apothecary Hmm, they're generally Ok, but if handled improperly they can be a bit nasty. And I certainly wouldn't advise drinking the potion!",
        );
        expect(said[said.length - 1]).toBe('Harness Ok, thanks.');
        expect(stage()).toBe(50);
    }, 180_000);

    it('finds berries by the mine south-east of Varrock, and has the potion made of them', async () => {
        await walker.go(3267, 3363, 2);
        await walker.take('rs:cadava_berries');
        await walker.go(3195, 3403, 1);
        const said = [...(await walker.talk('Apothecary')), ...(await walker.outcome())];
        expect(said).toEqual([
            'Apothecary Well done. You have the berries.',
            'You hand over the berries, which the Apothecary shakes up in a vial of strange liquid.',
            'Apothecary Phew! Here is what you need.',
            'The Apothecary gives you a Cadava potion.',
        ]);
    }, 300_000);

    it('thinks better of drinking it', async () => {
        await walker.item('rs:cadava_potion', 'Drink');
        await walker.outcome(["No, I'm having second thoughts now."]);
        expect(walker.chat).toContain('You decide against drinking the potion.');
        expect(walker.count('rs:cadava_potion')).toBe(1);
    }, 120_000);

    it('has Romeo see the potion', async () => {
        await walker.go(3211, 3424, 2);
        expect(await walker.talk('Romeo')).toContain("Romeo Ooohh, that's the potion is it? Rather you than me!");
    }, 180_000);

    const hearsOfWhiskey = async (): Promise<void> => {
        await walker.go(3254, 3482, 1);
        const said = await walker.talk('Father Lawrence');
        expect(said.slice(0, 2)).toEqual([
            'Father Lawrence Oh to be a father in the times of whiskey.',
            'Father Lawrence I sing and I drink and I wake up in gutters.',
        ]);
        // One of two, by chance
        expect([
            ['Father Lawrence Top of the morning to you.'],
            ['Father Lawrence To err is human, to forgive, quite difficult.', 'Father Lawrence I need a think I drink.'],
        ]).toContainEqual(said.slice(2));
    };

    it('ends with five quest points and nothing else', async () => {
        await upToJuliet();
        await walker.talk('Juliet');
        await walker.outcome();
        expect(stage()).toBe(60);
        const learnt = () => walker.me.skills.values.map(({ exp }) => exp);
        const carried = () => walker.me.inventory.items.filter(Boolean).length;
        const before = { points: walker.me.getQuestPoints(), learnt: learnt(), carried: carried() };
        await downFromJuliet();
        // He is needed no more, and asks after no berries
        await hearsOfWhiskey();
        await walker.go(3211, 3424, 2);
        await walker.talk('Romeo');
        await walker.outcome();
        expect(walker.me.getQuest(QUEST).complete).toBe(true);
        expect(await walker.screen()).toContain('You have completed the Romeo & Juliet Quest!');
        expect({ points: walker.me.getQuestPoints() - 5, learnt: learnt(), carried: carried() }).toEqual(before);
    }, 420_000);

    it('is greeted by Father Lawrence the same way afterwards', async () => {
        walker.me.interfaceState.closeAllSlots();
        await hearsOfWhiskey();
    }, 240_000);

    it('hears no more of the plan in Juliet’s house', async () => {
        await walker.go(3157, 3434);
        expect(await walker.talk('Draul Leptoc')).toEqual(["Draul Leptoc I suppose you're quite pleased with yourself now..."]);
        await upToJuliet();
        expect(await walker.talk('Phillipa')).toEqual([
            'Phillipa Hello, I seem to be getting on really well with that dashing lovely dovely, Romeo. Pity about poor Juliet - she missed out there I reckon!',
        ]);
    }, 240_000);
});
