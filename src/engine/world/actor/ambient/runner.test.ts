import type { Player } from '@engine/world/actor/player/player';
import { flushPromises, playTick } from '@engine/world/actor/utils/_testing';
import { Position } from '@engine/world/position';
import { createCharacter } from './_testing';
import { type AmbientProviders, type CharacterSheet, startAmbient } from './runner';

jest.mock('@engine/util/rng', () => ({ random: () => mockRoll, randomBetween: (min: number) => min }));
let mockRoll = 0.1;

const SHEET: CharacterSheet = {
    start: 'post',
    moodDrift: 0.5,
    breakOff: ['Duty calls.'],
    states: {
        post: {
            kind: 'post',
            wait: [2, 2],
            edges: [
                { to: 'notice', weight: 10, when: [{ playersWithin: 2 }] },
                { to: 'hail', weight: 10, when: [{ partnerWithin: 4 }, { notSince: 'chat', ticks: 20 }] },
                { to: 'fidget', weight: 1 },
            ],
        },
        fidget: {
            kind: 'fidget',
            beats: [
                {
                    to: [
                        { animation: 2111, face: 'left', hold: 2 },
                        { face: 'front', hold: 1 },
                    ],
                    weight: 1,
                },
            ],
            edges: [{ to: 'post', weight: 1 }],
        },
        notice: { kind: 'notice', within: 2, lines: ['Move along.'], chance: 1, hold: 2, again: 100, edges: [{ to: 'post', weight: 1 }] },
        hail: {
            kind: 'hail',
            within: 4,
            topics: [{ to: 'quiet', weight: 1 }],
            mark: 'chat',
            edges: [{ to: 'post', weight: 1 }],
        },
        salute: { kind: 'salute', within: 3, who: ['captain'], beat: { animation: 2112, hold: 2 }, edges: [{ to: 'post', weight: 1 }] },
    },
    topics: {
        quiet: {
            start: 'open',
            pace: 2,
            beats: {
                open: { speaker: 'a', say: 'Quiet today.', next: [{ to: 'reply', weight: 1 }] },
                reply: { speaker: 'b', say: 'Too quiet.', next: [] },
            },
        },
    },
};

/**
 * Nobody and nothing around unless a test says so.
 */
const alone = (overrides: AmbientProviders = {}): AmbientProviders => ({ playersNear: () => [], npcsNear: () => [], ...overrides });

describe('a background character', () => {
    let guard: ReturnType<typeof createCharacter>;

    beforeEach(() => {
        guard = createCharacter('guard');
    });

    it('stops wandering and faces its post', () => {
        startAmbient(guard.npc, SHEET, alone());

        expect(guard.npc.haltRandomMovement).toHaveBeenCalled();
        expect(guard.npc.face).toHaveBeenCalledWith(new Position(3200, 3202, 0), false);
    });

    it('fidgets after its wait at the post, then returns to it', async () => {
        const runner = startAmbient(guard.npc, SHEET, alone());

        // Started between ticks, as at a spawn: its first wait counts from the coming tick
        await guard.advance(3);
        expect(guard.animations()).toEqual([2111]);
        expect(runner.state).toBe('fidget');

        await guard.advance(3);
        expect(runner.state).toBe('post');
    });

    it('notices a player once, and again only after a while', async () => {
        const player = { position: new Position(3201, 3200, 0) } as Player;
        startAmbient(guard.npc, SHEET, alone({ playersNear: () => [player] }));

        await guard.advance(3);
        expect(guard.npc.face).toHaveBeenCalledWith(player, false);
        expect(guard.lines()).toEqual(['Move along.']);

        await guard.advance(12);
        expect(guard.lines()).toEqual(['Move along.']);
    });

    it('holds still for a player and carries on when released', async () => {
        const runner = startAmbient(guard.npc, SHEET, alone());
        runner.pause();

        await guard.advance(6);
        expect(guard.animations()).toEqual([]);

        runner.resume();
        await guard.advance(3);
        expect(guard.animations()).toEqual([2111]);
    });
});

describe('two background characters', () => {
    let a: ReturnType<typeof createCharacter>;
    let b: ReturnType<typeof createCharacter>;

    /**
     * Both characters tick together, as the world ticks every NPC.
     */
    const advance = async (ticks: number) => {
        for (let i = 0; i < ticks; i++) {
            await playTick(
                () => a.tick(),
                () => b.tick(),
            );
        }
    };

    beforeEach(() => {
        a = createCharacter('guard', { x: 3200, y: 3200 });
        b = createCharacter('guard', { x: 3202, y: 3200 });
        const near = (self: unknown) => [a.npc, b.npc].filter(npc => npc !== self);
        startAmbient(a.npc, SHEET, alone({ npcsNear: self => near(self) }));
        startAmbient(
            b.npc,
            { ...SHEET, states: { ...SHEET.states, post: { kind: 'post', wait: [6, 6], edges: [{ to: 'fidget', weight: 1 }] } } },
            alone({ npcsNear: self => near(self) }),
        );
    });

    it('strike up a conversation and both take part', async () => {
        await advance(3);
        expect(a.lines()).toEqual(['Quiet today.']);

        await advance(2);
        expect(b.lines()).toEqual(['Too quiet.']);
    });

    it('do not fidget while talking, and go back to their posts after', async () => {
        await advance(5);
        expect(b.animations()).toEqual([]);

        await advance(10);
        expect(b.animations()).toEqual([2111]);
    });

    it('do not talk again until the mark has aged', async () => {
        await advance(14);

        expect(a.lines()).toEqual(['Quiet today.']);
    });
});
