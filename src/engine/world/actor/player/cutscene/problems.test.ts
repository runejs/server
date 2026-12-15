import { cutsceneLength, cutsceneProblems, stageBounds } from './problems';
import { Cutscene } from './schema';

const base = {
    id: 'knight_arrives',
    stage: { around: { x: 2758, y: 3500 } },
    player: { at: { x: 2758, y: 3497 } },
    actors: { knight: { npc: 'rs:white_knight', at: { x: 2758, y: 3505 } } },
};

const parse = (extra: object) => Cutscene.parse({ ...base, ...extra });

describe('cutscene data', () => {
    it('accepts a cutscene that walks, speaks and moves the camera', () => {
        const cutscene = parse({
            steps: [
                { at: 0, camera: { moveTo: { x: 2754, y: 3494, height: 600 }, lookAt: { x: 2758, y: 3502, height: 100 } } },
                { at: 1, actor: 'knight', walk: [{ x: 2758, y: 3500 }], ticks: 5 },
                { at: 6, actor: 'knight', say: 'Hold!', anim: 7, face: 'player' },
                { at: 7, dialogue: [{ who: 'npc', actor: 'knight', text: 'Give me the Grail.' }] },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([]);
        expect(cutsceneLength(cutscene)).toBe(8);
    });

    it('rejects shapes the runner cannot play', () => {
        const bad = [
            { steps: [{ at: 0, actor: 'knight' }] },
            { steps: [{ at: 0, actor: 'knight', walk: [{ x: 1, y: 1 }], run: [{ x: 1, y: 1 }] }] },
            { steps: [{ at: 0, actor: 'knight', say: 'Hi', ticks: 3 }] },
            { steps: [{ at: 0, camera: {} }] },
            { steps: [{ at: 0, camera: { moveTo: { x: 1, y: 1, height: 100 }, speed: { base: 2, scale: 100 } } }] },
            { steps: [{ at: 0, dialogue: [{ who: 'npc', text: 'Who speaks?' }] }] },
            { steps: [{ at: 0, shake: { axis: 'roll', jitter: 1, amplitude: 1, frequency: 1 } }] },
            { steps: [{ at: 201, message: 'Too late.' }] },
        ];
        for (const extra of bad) {
            expect(Cutscene.safeParse({ ...base, ...extra }).success).toBe(false);
        }
    });

    it('names actors that are not on stage, or not yet, or no longer', () => {
        const cutscene = parse({
            actors: { ...base.actors, merlin: { npc: 'rs:merlin', at: { x: 2760, y: 3497 }, enters: 5 } },
            steps: [
                { at: 0, actor: 'lancelot', say: 'Here!' },
                { at: 1, actor: 'merlin', say: 'Too soon.' },
                { at: 2, actor: 'knight', despawn: true },
                { at: 3, actor: 'knight', say: 'Gone.' },
                { at: 4, dialogue: [{ who: 'npc', actor: 'player', text: 'Not an NPC.' }] },
                { at: 5, actor: 'player', transform: 'rs:goblin' },
            ],
        });
        const problems = cutsceneProblems(cutscene);
        expect(problems).toEqual([
            'steps.0: lancelot is not an actor on stage',
            'steps.1: merlin enters on tick 5, after this step',
            'steps.3: knight has already left the stage',
            'steps.4.dialogue.0: player is not an actor on stage',
            'steps.5: the player cannot be transformed or taken off the stage',
        ]);
    });

    it('moves only the player exactly, and one way of moving at a time', () => {
        const cutscene = parse({
            steps: [
                { at: 0, actor: 'knight', exactMove: { to: { x: 2758, y: 3504 }, ticks: 1, direction: 'SOUTH' } },
                { at: 1, actor: 'player', exactMove: { to: { x: 2758, y: 3495 }, ticks: 2, direction: 'NORTH' } },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([
            'steps.0.exactMove: only the player can be moved exactly; an NPC walks, runs or teleports',
        ]);
        const both = {
            at: 0,
            actor: 'player',
            teleport: { x: 2758, y: 3495 },
            exactMove: { to: { x: 2758, y: 3494 }, ticks: 1, direction: 'NORTH' },
        };
        expect(Cutscene.safeParse({ ...base, steps: [both] }).success).toBe(false);
    });

    it('measures walks against their budgets, running two tiles a tick', () => {
        const cutscene = parse({
            steps: [
                { at: 0, actor: 'knight', walk: [{ x: 2758, y: 3500 }], ticks: 3 },
                { at: 5, actor: 'knight', run: [{ x: 2758, y: 3494 }], ticks: 3 },
                { at: 9, actor: 'knight', run: [{ x: 2758, y: 3504 }], ticks: 4 },
            ],
            length: 12,
        });
        expect(cutsceneProblems(cutscene)).toEqual([
            'steps.0.ticks: 5 tiles take 5 ticks walking, not 3',
            'steps.2.ticks: 10 tiles take 5 ticks running, not 4',
            'steps.2: the run is still going when the cutscene ends on tick 12',
        ]);
    });

    it('keeps steps in order and on the stage, and the camera within reach', () => {
        const cutscene = parse({
            steps: [
                { at: 3, message: 'First.' },
                { at: 1, message: 'Out of order.' },
                { at: 4, actor: 'knight', teleport: { x: 2790, y: 3500 } },
                { at: 5, camera: { moveTo: { x: 2700, y: 3500, height: 500 } } },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([
            'steps.1: tick 1 comes after tick 3; list the steps in the order they play',
            'steps.2.teleport: 2790,3500 is off the stage (2744,3488 to 2767,3511)',
            "steps.3.camera: 2700,3500 is more than 32 tiles from the stage's middle",
        ]);
    });

    it('covers whole chunks around the middle of a private stage', () => {
        expect(stageBounds(parse({ steps: [{ at: 0, message: 'x' }] }))).toEqual({ x: 2744, y: 3488, w: 24, h: 24, level: 0 });
        expect(stageBounds(Cutscene.parse({ ...base, stage: 'shared', steps: [{ at: 0, message: 'x' }] }))).toBeNull();
    });
});
