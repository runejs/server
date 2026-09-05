import { createCharacter } from '@engine/world/actor/ambient/_testing';
import { checkGraph } from '@engine/world/actor/ambient/conversation';
import { ambientOf, startAmbient } from '@engine/world/actor/ambient/runner';
import { flushPromises } from '@engine/world/actor/utils/_testing';
import { GUARD_SHEETS, RECRUIT, RECRUIT_SHEET, VETERAN, VETERAN_SHEET } from './guards.characters';
import { EMOTE, GUARD_TOPICS } from './guards.topics';

jest.mock('@engine/util/rng', () => ({ random: () => mockRoll, randomBetween: (min: number) => min }));
let mockRoll = 0.1;

describe('the guards’ topics', () => {
    it.each(Object.keys(GUARD_TOPICS))('%s is a sound graph', topic => {
        expect(checkGraph(topic, GUARD_TOPICS[topic])).toEqual([]);
    });

    it('use only emotes the client has', () => {
        const known = new Set<number>(Object.values(EMOTE));
        for (const graph of Object.values(GUARD_TOPICS)) {
            for (const beat of Object.values(graph.beats)) {
                if (beat.animation !== undefined) {
                    expect(known.has(beat.animation)).toBe(true);
                }
            }
        }
    });
});

describe.each([
    ['veteran', VETERAN_SHEET],
    ['recruit', RECRUIT_SHEET],
])('the %s’s sheet', (_, sheet) => {
    it('starts at a state that exists', () => {
        expect(sheet.states[sheet.start]).toBeDefined();
    });

    it('leads only to states that exist', () => {
        for (const state of Object.values(sheet.states)) {
            for (const edge of state.edges) {
                expect(sheet.states[edge.to]).toBeDefined();
            }
        }
    });

    it('hails only with topics it has', () => {
        for (const state of Object.values(sheet.states)) {
            if (state.kind === 'hail') {
                for (const topic of state.topics) {
                    expect(sheet.topics[topic.to]).toBeDefined();
                }
            }
        }
    });

    it('keeps its lines short enough to read overhead', () => {
        for (const state of Object.values(sheet.states)) {
            if (state.kind === 'notice') {
                for (const line of state.lines) {
                    expect(line.length).toBeLessThanOrEqual(70);
                }
            }
        }
        for (const line of sheet.breakOff) {
            expect(line.length).toBeLessThanOrEqual(70);
        }
    });
});

describe('a veteran and a recruit at the gate', () => {
    let veteran: ReturnType<typeof createCharacter>;
    let recruit: ReturnType<typeof createCharacter>;

    const advance = async (ticks: number) => {
        for (let i = 0; i < ticks; i++) {
            veteran.tick();
            recruit.tick();
            await flushPromises();
        }
    };

    beforeEach(() => {
        mockRoll = 0.1;
        veteran = createCharacter(VETERAN, { x: 2967, y: 3388 });
        recruit = createCharacter(RECRUIT, { x: 2968, y: 3386 });
        const near = (self: unknown) => [veteran.npc, recruit.npc].filter(npc => npc !== self);
        startAmbient(veteran.npc, GUARD_SHEETS[VETERAN], { playersNear: () => [], npcsNear: self => near(self), hour: () => 12 });
        startAmbient(recruit.npc, GUARD_SHEETS[RECRUIT], { playersNear: () => [], npcsNear: self => near(self), hour: () => 12 });
    });

    it('the recruit salutes the veteran once its wait at the post is up', async () => {
        await advance(50);

        expect(recruit.animations()).toContain(EMOTE.salute);
    });

    it('the two talk within a few minutes, each saying something', async () => {
        await advance(400);

        expect(veteran.lines().length).toBeGreaterThan(0);
        expect(recruit.lines().length).toBeGreaterThan(0);
    });

    it('every line said is one a topic or a sheet has', async () => {
        await advance(400);

        const known = new Set<string>();
        for (const graph of Object.values(GUARD_TOPICS)) {
            for (const beat of Object.values(graph.beats)) {
                if (beat.say) {
                    known.add(beat.say);
                }
            }
        }
        for (const sheet of [VETERAN_SHEET, RECRUIT_SHEET]) {
            sheet.breakOff.forEach(line => known.add(line));
        }
        for (const line of [...veteran.lines(), ...recruit.lines()]) {
            expect(known.has(line)).toBe(true);
        }
    });

    describe('after the veteran catches a thief', () => {
        const thiefLines = new Set(
            Object.values(GUARD_TOPICS.thief.beats)
                .map(beat => beat.say)
                .filter((line): line is string => !!line),
        );

        beforeEach(async () => {
            await advance(1);
            ambientOf(veteran.npc)?.mark('caught');
            ambientOf(recruit.npc)?.mark('sawThief');
        });

        it('the next conversation is about the thief', async () => {
            await advance(200);

            const said = [...veteran.lines(), ...recruit.lines()];
            expect(said.some(line => thiefLines.has(line))).toBe(true);
        });
    });

    describe('while a player stands close after a thief was caught', () => {
        it('the veteran is wary rather than civil', async () => {
            const player = { position: veteran.npc.position } as never;
            veteran = createCharacter(VETERAN, { x: 2967, y: 3388 });
            startAmbient(veteran.npc, GUARD_SHEETS[VETERAN], { playersNear: () => [player], npcsNear: () => [], hour: () => 12 });
            ambientOf(veteran.npc)?.mark('caught');

            await advance(80);

            const wary = GUARD_SHEETS[VETERAN].states.noticeWary;
            const lines = wary.kind === 'notice' ? wary.lines : [];
            expect(veteran.lines().some(line => lines.includes(line))).toBe(true);
        });
    });

    describe('over an hour', () => {
        it('tells a story a chapter at a time, in order', async () => {
            await advance(6000);

            const said = [...veteran.lines(), ...recruit.lines()];
            const chapters = ['Seen Ned?', "Ned's eyes are still resting.", "The note's gone.", 'Ned woke up.'];
            const told = chapters.filter(line => said.includes(line));
            expect(told.length).toBeGreaterThanOrEqual(2);
            expect(told).toEqual(chapters.slice(0, told.length));
            expect(said.filter(line => line === 'Seen Ned?')).toHaveLength(1);
        });
    });

    describe('a player who keeps coming back', () => {
        it('is greeted differently the more often the recruit has seen them', async () => {
            const player = { position: recruit.npc.position } as never;
            recruit = createCharacter(RECRUIT, { x: 2968, y: 3386 });
            startAmbient(recruit.npc, GUARD_SHEETS[RECRUIT], { playersNear: () => [player], npcsNear: () => [], hour: () => 12 });

            await advance(1200);

            const notice = GUARD_SHEETS[RECRUIT].states.notice;
            const familiar = notice.kind === 'notice' ? (notice.familiar ?? []).flatMap(tier => tier.lines) : [];
            expect(recruit.lines().some(line => familiar.includes(line))).toBe(true);
        });
    });

    describe('a player who waves', () => {
        it('gets a wave back from the recruit', async () => {
            const player = { position: recruit.npc.position } as never;
            await advance(1);
            ambientOf(recruit.npc)?.react(EMOTE.wave, player);
            await advance(2);

            expect(recruit.animations()).toContain(EMOTE.wave);
        });
    });
});
