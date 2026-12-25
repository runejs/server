import { cutsceneLength, cutsceneProblems, stageBounds, stageLevel } from './problems';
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

    it('lets an npc line be spoken off stage by an NPC config (a narrator), but not by both an actor and an NPC', () => {
        const narrated = parse({
            steps: [{ at: 0, dialogue: [{ who: 'npc', npc: 'rs:gypsy_aris', text: 'Wally managed to arrive...' }] }],
        });
        expect(cutsceneProblems(narrated)).toEqual([]);
        expect(
            Cutscene.safeParse({
                ...base,
                steps: [{ at: 0, dialogue: [{ who: 'npc', actor: 'knight', npc: 'rs:gypsy_aris', text: 'Both.' }] }],
            }).success,
        ).toBe(false);
        expect(
            Cutscene.safeParse({ ...base, steps: [{ at: 0, dialogue: [{ who: 'text', npc: 'rs:gypsy_aris', text: 'Narrated.' }] }] })
                .success,
        ).toBe(false);
    });

    it("takes RuneScript's own numbers: a snap's rates, a forced walk, a projectile's cycles, slope and offset", () => {
        const cutscene = parse({
            steps: [
                // cam_moveto(..., 100, 232): at once, the rates kept (Lost City quest_ikov ikov_dungeon.rs2:187)
                { at: 0, camera: { moveTo: { x: 2754, y: 3494, height: 1000 }, speed: { base: 100, scale: 232 } } },
                { at: 0, actor: 'player', walk: [{ x: 2756, y: 3497 }], ticks: 2, forced: true },
                {
                    at: 1,
                    projectile: {
                        from: 'knight',
                        to: 'player',
                        gfx: 1,
                        startHeight: 31,
                        endHeight: 31,
                        delay: 76,
                        duration: 130,
                        slope: 32,
                        offset: 128,
                    },
                },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([]);
    });

    it('rejects shapes the runner cannot play', () => {
        const bad = [
            { steps: [{ at: 0, actor: 'knight' }] },
            { steps: [{ at: 0, actor: 'knight', walk: [{ x: 1, y: 1 }], run: [{ x: 1, y: 1 }] }] },
            { steps: [{ at: 0, actor: 'knight', say: 'Hi', ticks: 3 }] },
            { steps: [{ at: 0, camera: {} }] },
            { steps: [{ at: 0, camera: { moveTo: { x: 1, y: 1, height: 100 }, speed: { base: 2, scale: 256 } } }] },
            { steps: [{ at: 0, actor: 'knight', say: 'Hi', forced: true }] },
            { steps: [{ at: 0, actor: 'knight', say: 'Hi', cutShort: true }] },
            { steps: [{ at: 0, projectile: { from: 'knight', to: 'player', gfx: 1, ticks: 2, duration: 60 } }] },
            { steps: [{ at: 0, projectile: { from: 'knight', to: 'player', gfx: 1, delay: 60, duration: 60 } }] },
            { steps: [{ at: 0, projectile: { from: 'knight', to: 'player', gfx: 1, slope: 256 } }] },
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
                { at: 5, actor: 'player', despawn: true },
            ],
        });
        const problems = cutsceneProblems(cutscene);
        expect(problems).toEqual([
            'steps.0: lancelot is not an actor on stage',
            'steps.1: merlin enters on tick 5, after this step',
            'steps.3: knight has already left the stage',
            'steps.4.dialogue.0: player is not an actor on stage',
            'steps.5: the player cannot be taken off the stage',
        ]);
    });

    it("lets the player take an NPC's look, as the vision plays them as Wally", () => {
        expect(cutsceneProblems(parse({ steps: [{ at: 0, actor: 'player', transform: 'rs:goblin' }] }))).toEqual([]);
    });

    it('goes on past a line without continue only at the end of its step', () => {
        const cutscene = parse({
            steps: [
                { at: 0, dialogue: [{ who: 'text', text: 'Held.', continue: false }] },
                {
                    at: 1,
                    dialogue: [
                        { who: 'text', text: 'Held too soon.', continue: false },
                        { who: 'text', text: 'Clicked.' },
                    ],
                },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([
            'steps.1.dialogue.0: a line without continue is the last of its step: the cutscene goes on past it',
        ]);
        expect(Cutscene.safeParse({ ...base, steps: [{ at: 0, dialogue: [{ who: 'text', name: 'A', text: 'B' }] }] }).success).toBe(false);
    });

    it('moves only the player exactly, and one way of moving at a time', () => {
        const cutscene = parse({
            steps: [
                { at: 0, actor: 'knight', hidden: true },
                { at: 0, actor: 'player', hidden: true },
                { at: 0, actor: 'knight', exactMove: { to: { x: 2758, y: 3504 }, ticks: 1, direction: 'SOUTH' } },
                { at: 1, actor: 'player', exactMove: { to: { x: 2758, y: 3495 }, ticks: 2, direction: 'NORTH' } },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([
            'steps.0.hidden: only the player can be hidden; an NPC enters late or despawns',
            'steps.2.exactMove: only the player can be moved exactly; an NPC walks, runs or teleports',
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

    it('lets a run that may be cut short outlast the cutscene', () => {
        const away = { at: 9, actor: 'knight', run: [{ x: 2758, y: 3495 }] };
        const ending = (step: object) => cutsceneProblems(parse({ steps: [step], length: 10 }));
        expect(ending(away)).toEqual(['steps.0: the run is still going when the cutscene ends on tick 10']);
        expect(ending({ ...away, cutShort: true })).toEqual([]);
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

    it('names an actor used where it is not on stage: not entered yet, or gone, as a face, a projectile end or a speaker', () => {
        const cutscene = parse({
            actors: { ...base.actors, merlin: { npc: 'rs:merlin', at: { x: 2760, y: 3497 }, enters: 5 } },
            steps: [
                { at: 1, actor: 'knight', face: 'merlin' },
                { at: 2, projectile: { from: 'merlin', to: 'knight', gfx: 91 } },
                { at: 3, dialogue: [{ who: 'npc', actor: 'merlin', text: 'Not yet here.' }] },
                { at: 5, actor: 'merlin', face: 'knight' },
                { at: 6, actor: 'knight', despawn: true },
                { at: 7, actor: 'merlin', face: 'knight' },
                { at: 8, projectile: { from: 'merlin', to: 'knight', gfx: 91 } },
                { at: 9, dialogue: [{ who: 'npc', actor: 'knight', text: 'Gone.' }] },
            ],
        });
        expect(cutsceneProblems(cutscene)).toEqual([
            'steps.0.face: merlin enters on tick 5, after this step',
            'steps.1.projectile: merlin enters on tick 5, after this step',
            'steps.2.dialogue.0: merlin enters on tick 5, after this step',
            'steps.5.face: knight has already left the stage',
            'steps.6.projectile: knight has already left the stage',
            'steps.7.dialogue.0: knight has already left the stage',
        ]);
    });

    it('names an actor that would enter after the cutscene has ended', () => {
        const cutscene = parse({
            actors: { ...base.actors, late: { npc: 'rs:merlin', at: { x: 2760, y: 3497 }, enters: 4 } },
            steps: [{ at: 0, message: 'Wait.' }],
            length: 4,
        });
        expect(cutsceneProblems(cutscene)).toEqual(['actors.late.enters: late would enter on tick 4, but the cutscene ends on tick 4']);
    });

    it("puts a tile without a level on the stage's floor, which a shared stage names through player.at", () => {
        const steps = [{ at: 0, message: 'x' }];
        expect(
            stageLevel(parse({ stage: { around: { x: 2758, y: 3500, level: 1 } }, player: { at: { x: 2758, y: 3497, level: 1 } }, steps })),
        ).toBe(1);
        expect(stageLevel(parse({ steps }))).toBe(0);
        const shared = Cutscene.parse({ ...base, stage: 'shared', player: { at: { x: 2758, y: 3497, level: 2 } }, steps });
        expect(stageLevel(shared)).toBe(2);
        expect(cutsceneProblems(shared)).toEqual([]);
        const unnamed = Cutscene.parse({ ...base, stage: 'shared', steps });
        expect(stageLevel(unnamed)).toBeNull();
        expect(cutsceneProblems(unnamed)).toEqual([
            'player.at.level: a shared-stage cutscene names the floor it plays on: give player.at a level',
        ]);
    });

    it('keeps the chatbox to a caption, sounds to the stage and bars to their length', () => {
        const captioned = parse({ caption: 'You close your eyes.', steps: [{ at: 0, dialogue: [{ who: 'text', text: 'Wake up.' }] }] });
        expect(cutsceneProblems(captioned)).toEqual([
            "steps.0.dialogue: the chatbox shows the cutscene's caption all through, and a dialogue would take its place",
        ]);
        const far = parse({ steps: [{ at: 0, sound: { id: 1, from: { x: 2700, y: 3500 }, radius: 5 } }] });
        expect(cutsceneProblems(far)[0]).toContain('steps.0.sound: 2700,3500 is off the stage');
        const step = (more: object) => Cutscene.safeParse({ ...base, steps: [{ at: 0, ...more }] }).success;
        expect(step({ sound: { id: 1, radius: 5 } })).toBe(false);
        expect(step({ actor: 'knight', hit: { damage: 3, left: 4, of: 3 } })).toBe(false);
        expect(Cutscene.safeParse({ ...base, hides: { tabs: { but: ['spellbook'] } }, steps: [{ at: 0, message: 'x' }] }).success).toBe(
            false,
        );
    });
});
