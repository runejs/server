import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The common people answer when spoken to: a man, a monk who heals, a gnome woman and a banker, each with one of the
 * conversations of 2006 rather than "not interested in talking".
 */
const BARBARIAN_LINES = ['Wanna fight?', 'Ah, you come for fight, ja?', 'You look funny.', 'Grrr!', 'What you want?', 'Go Away!'];

describe('talking to the common people', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        // Some of what they say ends in a challenge to a fight, and the blows would break off every talk after it
        npc.despawn();
        // Or in a question the scene has no answer to, which would stand there still as the next one is spoken to, and be taken for their words
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        expect((await player.interfaces()).interfaces.chatbox).toBeNull();
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 64 });
        npcs.man = await scene.spawnNpc('rs:man', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.secondMan = await scene.spawnNpc('rs:man:0', { x: 3221, y: 3222 }, 'SOUTH');
        npcs.thirdMan = await scene.spawnNpc('rs:man:1', { x: 3222, y: 3222 }, 'SOUTH');
        npcs.monk = await scene.spawnNpc('rs:monk', { x: 3224, y: 3222 }, 'SOUTH');
        npcs.gnomeWoman = await scene.spawnNpc('rs:gnome_woman', { x: 3220, y: 3214 }, 'NORTH');
        npcs.banker = await scene.spawnNpc('rs:banker:495', { x: 3224, y: 3214 }, 'NORTH');
        npcs['rs:man:0'] = await scene.spawnNpc('rs:man:0', { x: 3218, y: 3218 }, 'EAST');
        npcs['rs:man:1'] = await scene.spawnNpc('rs:man:1', { x: 3226, y: 3218 }, 'WEST');
        npcs['rs:barbarian:3247'] = await scene.spawnNpc('rs:barbarian:3247', { x: 3222, y: 3223 }, 'SOUTH');
        npcs['rs:barbarian:3261'] = await scene.spawnNpc('rs:barbarian:3261', { x: 3222, y: 3213 }, 'NORTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a man answer "Hello, how\'s it going?" with one of the town\'s 23 replies', async () => {
        const said = await talkTo(npcs.man, ['Do you want to trade?']);
        expect(said).toContain("Hello, how's it going?");
        expect(said).not.toContain('not interested in talking');
        const replies = [
            'goblins',
            'How can I help you?',
            "I'm in a hurry",
            "I'm fine, how are you?",
            'Nice weather',
            "I'm very well thank you.",
            'Who are you?',
            'new king',
            'Not too bad thanks.',
            'Are you asking for a fight?',
            "I'm busy right now.",
            'Hello.',
            'None of your business.',
            'Do you wish to trade?',
            "I'm in search of a quest.",
            "I'm in search of enemies to kill.",
            'spare change',
            'killing citizens at random',
            "I don't want to buy anything",
            'classified information',
            'Have this flier...',
            'Yo, wassup!',
        ];
        expect(replies.some(reply => said.includes(reply))).toBe(true);
    });

    it('has the two other men of the towns, ids 2 and 3, answer too', async () => {
        for (const man of [npcs.secondMan, npcs.thirdMan]) {
            const said = await talkTo(man, ['Do you want to trade?']);
            expect(said).toContain("Hello, how's it going?");
            expect(said).not.toContain('not interested in talking');
        }
    });

    it('has a monk heal a hurt player', async () => {
        self().skills.setLevel('hitpoints', 5);
        const said = await talkTo(npcs.monk, ["Can you heal me? I'm injured."]);
        expect(said).toContain('Greetings traveller.');
        expect(said).toContain('Ok.');
        // Two and a fifth of 99
        expect(self().skills.hitpoints.level).toBe(5 + 2 + 19);
    });

    it('has a gnome woman share a word', async () => {
        const said = await talkTo(npcs.gnomeWoman);
        expect(said).toContain('Hello.');
        expect(
            ['wise words', 'thorns', 'good night out', 'so many humans', 'worn out', 'eating properly'].some(line => said.includes(line)),
        ).toBe(true);
    });

    it('has a banker say where the player is, by its name of 2006', async () => {
        const said = await talkTo(npcs.banker, ['What is this place?', "Didn't you used to be called the Bank of Varrock?"]);
        expect(said).toContain('Good day, how may I help you?');
        expect(said).toContain('This is a branch of the Bank of RuneScape. We have branches in many towns.');
        expect(said).toContain("They acted as if we didn't know what town we were in or something.");
    });

    it.each([
        ['rs:man:0', ["Hello, how's it going?"]],
        ['rs:man:1', ["Hello, how's it going?"]],
        ['rs:barbarian:3247', BARBARIAN_LINES],
        ['rs:barbarian:3261', BARBARIAN_LINES],
    ])('has %s answer like the others of their kind', async (key, lines) => {
        const said = await talkTo(npcs[key]);
        expect(lines.some(line => said.includes(line))).toBe(true);
    });
});
