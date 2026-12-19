import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

// The fixture `errand` saga casts Romeo as Gudrun the Patient; it is loaded as the world boots
process.env.RUNEJS_DYNAMIC_QUESTS = join(__dirname, 'fixtures', 'dynamic-quests');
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

    beforeAll(async () => {
        scene = await Scene.create({ seed: 89 });
        scene.placePlayer({ at: BESIDE_ROMEO, quests: { 'rs:romeo_and_juliet': 10 } });
        const romeo = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        romeoRef = `npc:${romeo.worldIndex}`;
        ({ player, time } = await scene.begin());
        await player.click(romeoRef, 'Talk-to');
        said = await talkThrough(player, time, [], 30);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("answers with the quest's Romeo for a player in the middle of Romeo & Juliet", () => {
        expect(said).toContain('Go and speak with Juliet!');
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
});
