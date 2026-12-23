import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

// The fixture `errand` saga casts Romeo as Gudrun the Patient; it is loaded as the world boots. Here it casts Sir Palomedes too,
// who has an everyday talk of his own (npcs/camelot/knights.plugin.ts), with a beat before the saga starts and none after
const questRoot = mkdtempSync(join(tmpdir(), 'dq-quests-'));
cpSync(join(__dirname, 'fixtures', 'dynamic-quests'), questRoot, { recursive: true });
const KNIGHT_BEAT = 'Gudrun is looking for a bucket. Have you one?';
const KNIGHT_IDLE = 'Not now. I am counting buckets.';
const amend = (file: string, change: (json: any) => void): void => {
    const path = join(questRoot, 'errand', file);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    change(json);
    writeFileSync(path, JSON.stringify(json));
};
amend('saga.json', saga => saga.cast.push({ role: 'knight', npc: 'rs:sir_palomedes', name: 'The Bucket Knight', idle: KNIGHT_IDLE }));
amend(join('beats', 'errand.json'), beats =>
    beats.push({ id: 'knight', entry: { on: { talk: 'knight' }, acts: [0] }, lines: [{ who: 'npc', text: KNIGHT_BEAT }] }),
);
process.env.RUNEJS_DYNAMIC_QUESTS = questRoot;
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * One NPC a classic quest and a dynamic quest both speak through: a player in the middle
 * of Romeo & Juliet always gets the quest's Romeo, never the saga, and the click gets one answer, not two.
 */
describe('Romeo, wanted by Romeo & Juliet and by a dynamic quest', () => {
    const BESIDE_ROMEO = { x: 3222, y: 3218 };
    const SAGA_OPENING = 'You there. Have you seen a bucket?';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: string;
    let romeoRef: string;
    let knightRef: string;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 89 });
        scene.placePlayer({ at: BESIDE_ROMEO, quests: { 'rs:romeo_and_juliet': 10 } });
        const romeo = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        romeoRef = `npc:${romeo.worldIndex}`;
        knightRef = `npc:${(await scene.spawnNpc('rs:sir_palomedes', { x: 3221, y: 3218 })).worldIndex}`;
        ({ player, time } = await scene.begin());
        await player.click(romeoRef, 'Talk-to');
        said = await talkThrough(player, time, [], 30);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("answers with the quest's Romeo for a player in the middle of Romeo & Juliet", () => {
        // The quest's talk for one sent to find Juliet who has not (OSRS's transcript, "Talking to Romeo again")
        expect(said).toContain('You asked me to look for Juliet for you!');
        expect(said).toContain('Nothing so far, but I need to ask a few questions?');
    });

    it('does not let the saga answer as well', () => {
        expect(said).not.toContain(SAGA_OPENING);
        expect(said).not.toContain('Gudrun the Patient');
    });

    describe('for a player in the middle of the saga, with no beat written for this talk', () => {
        let answered: string;

        beforeAll(async () => {
            // Romeo & Juliet not started; the saga in an act with no talk beat (the fixture has beats for acts 0 and 1)
            const server = scene.world.findPlayer(scene.username)!;
            server.getQuest('rs:romeo_and_juliet').progress = 0;
            server.getQuest('dq:harness_errand').metadata.dynamic = { act: 2, flags: [], journal: [], played: [] };
            await player.click(romeoRef, 'Talk-to');
            answered = await talkThrough(player, time, [], 30);
        }, 120_000);

        it("answers with the saga's idle line, so a frontier can be raised, not with the classic quest's small talk", () => {
            expect(answered).toContain('Gudrun the Patient');
            expect(answered).toContain('Hm.');
        });
    });

    describe('and a knight with an everyday talk, cast in the same saga', () => {
        const EVERYDAY = 'I do not know of any myself...';

        const hears = async (state: object): Promise<string> => {
            scene.world.findPlayer(scene.username)!.getQuest('dq:harness_errand').metadata.dynamic = {
                flags: [],
                journal: [],
                played: [],
                ...state,
            };
            await player.click(knightRef, 'Talk-to');
            return talkThrough(player, time, [], 30);
        };

        it('speaks the beat written for him, and not his everyday talk', async () => {
            const heard = await hears({ act: 0 });
            expect(heard).toContain(KNIGHT_BEAT);
            expect(heard).not.toContain(EVERYDAY);
        });

        it('gives his idle line while the saga is under way with no beat for him, and not his everyday talk', async () => {
            const heard = await hears({ act: 1 });
            expect(heard).toContain(KNIGHT_IDLE);
            expect(heard).not.toContain(EVERYDAY);
        });

        it('has his everyday talk back once the saga is over', async () => {
            const heard = await hears({ act: 1, ending: 'traded' });
            expect(heard).toContain(EVERYDAY);
            expect(heard).not.toContain(KNIGHT_IDLE);
        });
    });
});
