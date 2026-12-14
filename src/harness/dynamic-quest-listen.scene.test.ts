import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { ObservationEntry } from '../plugins/quests/dynamic/observe';
import type { World } from '../plugins/quests/dynamic/schema';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

// The keeper redraws the quest's area into its folder, so the scene works on a copy of the fixture, given an area
// around the courtyard the scene plays in. One session is enough to signal here, as the scene has only one.
const questRoot = mkdtempSync(join(tmpdir(), 'dq-quests-'));
cpSync(join(__dirname, 'fixtures', 'dynamic-quests'), questRoot, { recursive: true });
const worldFile = join(questRoot, 'errand', 'world.json');
const courtyard: World = {
    areas: [{ id: 'courtyard', description: 'The courtyard', from: { x: 3216, y: 3208 }, to: { x: 3231, y: 3231 } }],
    signalAfter: 1,
};
writeFileSync(worldFile, JSON.stringify(courtyard));
process.env.RUNEJS_DYNAMIC_QUESTS = questRoot;
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

interface Observations {
    world: World;
    signals: ObservationEntry[];
    recorded: ObservationEntry[];
}

/**
 * A quest listening in an area: a knight outside the cast gets the ordinary answer and the keeper hears of it later;
 * standing just outside the area tells the keeper players go further, and the keeper grows the area.
 */
describe('a dynamic quest listening in its area', () => {
    const QUEST = 'dq:harness_errand';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let pelleas: string;

    const observations = async (): Promise<Observations> =>
        (await handleAdminRequest({ op: 'dq_observations', quest: QUEST })) as Observations;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const spawned = await scene.spawnNpc('rs:sir_pelleas', { x: 3223, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        pelleas = `npc:${spawned.worldIndex}`;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('answers a knight outside the cast the ordinary way, and records it for the keeper', async () => {
        await player.click(pelleas, 'Talk-to');
        await time.advance(3);
        const chat = (await player.look()).chat.map(line => line.text);
        expect(chat).toContain('Sir Pelleas is not interested in talking.');

        const { signals } = await observations();
        expect(signals).toEqual([
            expect.objectContaining({
                area: 'courtyard',
                inside: true,
                kind: 'npc',
                target: 'rs:sir_pelleas',
                option: 'talk-to',
                count: 1,
                acts: [0],
            }),
        ]);
        expect(await handleAdminRequest({ op: 'dq_signals' })).toEqual([{ quest: QUEST, signals: 1 }]);
    });

    it('stays quiet once the keeper settles it', async () => {
        const [signal] = (await observations()).signals;
        await handleAdminRequest({ op: 'dq_settle', quest: QUEST, key: signal.key, verdict: 'ignored', note: 'a bystander' });
        expect((await observations()).signals).toEqual([]);
    });

    it('records where the player stands, and standing just outside the area signals', async () => {
        await time.advance(10);
        expect((await observations()).recorded).toEqual(
            expect.arrayContaining([expect.objectContaining({ kind: 'visit', inside: true, target: 'chunk:402,402,0' })]),
        );

        await player.walkTo(3234, 3218);
        // Twelve tiles at a walk, then a sample taken standing there.
        await time.advance(24);
        expect((await observations()).signals).toEqual([
            expect.objectContaining({ kind: 'visit', inside: false, area: 'courtyard', target: 'chunk:404,402,0' }),
        ]);
    });

    it('grows the area when the keeper redraws it, into the quest folder', async () => {
        const grown = { ...courtyard.areas[0], to: { x: 3239, y: 3231 } };
        expect(await handleAdminRequest({ op: 'dq_area', quest: QUEST, area: grown })).toEqual({ errors: [] });
        expect(JSON.parse(readFileSync(worldFile, 'utf8')).areas).toEqual([grown]);

        await time.advance(10);
        expect((await observations()).recorded).toEqual(
            expect.arrayContaining([expect.objectContaining({ kind: 'visit', inside: true, target: 'chunk:404,402,0' })]),
        );
    });
});
