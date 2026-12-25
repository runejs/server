import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * Rune Mysteries as khWXGF8spNs (21 July 2007) shows it, on foot from the castle to the tower, to Varrock and back, with tip.it's walkthrough
 * of 27 May 2006 and the RuneScape wiki of 7 September 2006. OSRS wrote this quest's words anew later. What is lost on the way, and the mine,
 * are in rune-mysteries.scene.
 */
describe('Rune Mysteries, as it was', () => {
    const QUEST = 'rs:rune_mysteries';
    const TALISMAN = 'rs:air_talisman';
    const CASTLE_STAIRS = { x: 3204, y: 3207 };
    const TOWER_LADDER = { x: 3104, y: 3162 };
    const THE_MINE = 'Can you teleport me to the Rune Essence?';

    let scene: Scene;
    let walker: Walker;

    const stage = () => walker.me.getQuest(QUEST).progress;
    const offers = (said: string[]): string[] => said.flatMap(line => (line.includes(' | ') ? line.split(' | ') : []));
    const toSedridor = async (): Promise<void> => {
        await walker.go(3105, 3162, 1);
        await walker.climb('Climb-down', TOWER_LADDER);
        await walker.go(3104, 9571, 1);
    };
    const upFromSedridor = async (): Promise<void> => {
        await walker.go(3104, 9576, 1);
        await walker.climb('Climb-up');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 45, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        // Strong enough for the muggers by Aubury's to leave them alone
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 40 },
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('may put the Duke off, and is given the talisman for the asking', async () => {
        await walker.go(3206, 3209);
        await walker.climb('Climb-up', CASTLE_STAIRS);
        await walker.go(3210, 3221, 2);
        const refused = await walker.talk('Duke Horacio', ['Have you any quests for me?', 'Not right now.']);
        expect(refused[0]).toBe('Duke Horacio Greetings. Welcome to my castle.');
        expect(refused).toContain('Have you any quests for me? | Where can I find money?');
        expect(refused).toContain("Duke Horacio Well, it's not really a quest but I recently discovered this strange talisman.");
        expect(refused).toContain('Sure, no problem. | Not right now.');
        expect(stage()).toBe(0);
        const said = await walker.talk('Duke Horacio', ['Have you any quests for me?', 'Sure, no problem.']);
        expect(said.slice(-2)).toEqual([
            'Duke Horacio Thank you very much, stranger. I am sure the head wizard will reward you for such an interesting find.',
            'The Duke hands you an air talisman.',
        ]);
        expect(walker.count(TALISMAN)).toBe(1);
    }, 240_000);

    it('need not hand it to the first wizard who asks, who proves himself, nor run his errand', async () => {
        await walker.go(3206, 3209);
        await walker.climb('Climb-down', CASTLE_STAIRS);
        await toSedridor();
        const said = await walker.talk('Sedridor', [
            "I'm looking for the head wizard.",
            "No, I'll only give it to the head wizard.",
            "No, I'm busy.",
        ]);
        expect(said.slice(0, 5)).toEqual([
            "Sedridor Welcome adventurer, to the world renowned Wizards' Tower. How may I help you?",
            "Nothing thanks, I'm just looking around. | What are you doing down here? | I'm looking for the head wizard.",
            "Harness I'm looking for the head wizard.",
            'Sedridor Oh, you are, are you? And just why would you be doing that?',
            'Harness The Duke of Lumbridge sent me to find him. I have this weird talisman he found. He said the head wizard would be very interested in it.',
        ]);
        expect(said).toContain("Ok, here you are. | No, I'll only give it to the head wizard.");
        expect(offers(said)).not.toContain(THE_MINE);
        expect(said).toContain('You hand the Talisman to the wizard.');
        expect(said).toContain("Yes, certainly. | No, I'm busy.");
        expect(walker.count(TALISMAN)).toBe(0);
        expect(stage()).toBe(2);
    }, 420_000);

    it('takes his package to Aubury, who has to be spoken to twice', async () => {
        const said = await walker.talk('Sedridor', ['Yes, certainly.']);
        expect(said).toContain('The head wizard gives you a package.');
        expect(offers(said)).not.toContain(THE_MINE);
        await upFromSedridor();
        await walker.go(3253, 3401, 1);
        const handed = await walker.talk('Aubury', ['I have been sent here with a package for you.']);
        expect(handed.slice(0, 2)).toEqual([
            'Aubury Do you want to buy some runes?',
            "Yes please! | Oh, it's a rune shop. No thank you, then. | I have been sent here with a package for you.",
        ]);
        expect(handed.slice(-2)).toEqual([
            'You hand Aubury the research package.',
            'Aubury This... this is incredible. Please, give me a few moments to quickly look over this, and then talk to me again.',
        ]);
        expect(walker.count('rs:notes')).toBe(0);
        const notes = await walker.talk('Aubury');
        expect(notes[0]).toMatch(/^Aubury My gratitude to you adventurer for bringing me these research notes\./);
        expect(notes[notes.length - 1]).toBe('Aubury gives you his research notes.');
        expect(walker.count('rs:notes')).toBe(1);
    }, 420_000);

    it('has the talisman back for the notes, and the way to the mine', async () => {
        await toSedridor();
        const points = walker.me.getQuestPoints();
        const said = await walker.talk('Sedridor');
        // After his greeting
        expect(said.slice(1, 5)).toEqual([
            'Sedridor Ah, Harness. How goes your quest? Have you delivered the research notes to my friend Aubury yet?',
            'Harness Yes, I have. He gave me some research notes to pass on to you.',
            'Sedridor May I have his notes then?',
            'Harness Sure. I have them here.',
        ]);
        expect(said).toContain('You hand the head wizard the research notes. He hands you back the Air Talisman.');
        await walker.outcome();
        expect(await walker.screen()).toContain('You have completed the Rune Mysteries Quest!');
        expect([walker.me.getQuestPoints() - points, walker.count(TALISMAN), walker.count('rs:notes')]).toEqual([1, 1, 0]);
        await walker.closeScreen();
        await walker.talk('Sedridor', [THE_MINE]);
        await walker.outcome();
        expect([walker.at.x >> 6, walker.at.y >> 6]).toEqual([45, 75]);
    }, 420_000);
});
