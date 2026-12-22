import { flushPromises } from '@engine/world/actor/utils/_testing';
import { createCharacter } from './_testing';
import { type Weighted, pick, Cooldowns } from './behaviour';
import { Conversation, type DialogueGraph, type Party, checkGraph } from './conversation';

jest.mock('@engine/util/rng', () => ({ random: () => mockRoll, randomBetween: (min: number) => min }));
let mockRoll = 0.1;

const GRAPH: DialogueGraph = {
    start: 'hello',
    pace: 3,
    beats: {
        hello: { speaker: 'a', say: 'Quiet today.', tags: ['quiet'], next: [{ to: 'reply', weight: 1 }] },
        reply: {
            speaker: 'b',
            say: 'Too quiet.',
            animation: 2113,
            next: [
                { to: 'callback', weight: 1, when: [{ said: 'quiet' }] },
                { to: 'shrug', weight: 1, when: [{ notSaid: 'quiet' }] },
            ],
        },
        callback: { speaker: 'a', say: 'You always say that.', mood: { b: -0.5 }, next: [] },
        shrug: { speaker: 'a', animation: 2113, next: [] },
    },
};

const party = (character: ReturnType<typeof createCharacter>, wait: (ticks: number) => Promise<void>, moods: number[]): Party => ({
    npc: character.npc,
    wait,
    face: jest.fn(),
    nudgeMood: by => moods.push(by),
    mark: jest.fn(),
});

describe('a conversation', () => {
    let a: ReturnType<typeof createCharacter>;
    let b: ReturnType<typeof createCharacter>;
    let conversation: Conversation;
    let moods: number[];

    beforeEach(() => {
        a = createCharacter('a');
        b = createCharacter('b');
        moods = [];
        const cooldowns = new Cooldowns();
        conversation = new Conversation(
            party(a, ticks => a.tickQueue.requestTicks({ ticks }), moods),
            party(b, ticks => b.tickQueue.requestTicks({ ticks }), moods),
            GRAPH,
            (ways: Weighted<string>[], said) =>
                pick(
                    ways,
                    { playersWithin: () => 0, partnerWithin: () => false, mood: 0, ticksSince: () => 0, hour: null, said },
                    cooldowns,
                    0,
                ),
        );
    });

    it('opens with the first beat at once', () => {
        conversation.run();

        expect(a.lines()).toEqual(['Quiet today.']);
    });

    it('answers at the pace of the graph', async () => {
        conversation.run();
        // Run between ticks: the first wait counts from the coming tick
        await a.advance(3);
        expect(b.lines()).toEqual([]);

        await a.advance(1);
        expect(b.lines()).toEqual(['Too quiet.']);
        expect(b.animations()).toEqual([2113]);
    });

    it('takes the way that refers back to what was said', async () => {
        conversation.run();
        await a.advance(7);

        expect(a.lines()).toEqual(['Quiet today.', 'You always say that.']);
        expect(moods).toEqual([-0.5]);
    });

    it('ends when the partner is gone', async () => {
        conversation.run();
        b.despawn();
        await a.advance(6);

        expect(a.lines()).toEqual(['Quiet today.']);
    });

    it('breaks off when interrupted, with the line of whoever was speaking', async () => {
        conversation.run(speaker => (speaker.npc === b.npc ? 'Later.' : 'Duty calls.'));
        await a.advance(4);
        conversation.interrupt('player');
        await a.advance(3);
        await flushPromises();

        expect(b.lines()).toEqual(['Too quiet.', 'Later.']);
        expect(a.lines()).toEqual(['Quiet today.']);
    });
});

describe('checking a graph', () => {
    it('passes a sound one', () => {
        expect(checkGraph('test', GRAPH)).toEqual([]);
    });

    it('names a beat that leads nowhere that ends', () => {
        const looping: DialogueGraph = {
            start: 'a',
            beats: {
                a: { speaker: 'a', say: 'Again?', next: [{ to: 'b', weight: 1 }] },
                b: { speaker: 'b', say: 'Again.', next: [{ to: 'a', weight: 1 }] },
            },
        };
        expect(checkGraph('loop', looping)).toEqual([
            'loop/a: no way from here ever ends the conversation',
            'loop/b: no way from here ever ends the conversation',
        ]);
    });

    it('names a long line and a missing beat', () => {
        const broken: DialogueGraph = {
            start: 'a',
            beats: { a: { speaker: 'a', say: 'x'.repeat(80), next: [{ to: 'nowhere', weight: 1 }] } },
        };
        expect(checkGraph('broken', broken)).toEqual([
            'broken/a: line is 80 characters, over 70',
            "broken/a: leads to 'nowhere', which does not exist",
            'broken/a: no way from here ever ends the conversation',
        ]);
    });
});
