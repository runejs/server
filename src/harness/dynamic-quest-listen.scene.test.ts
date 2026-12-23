import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { ObservationEntry } from '../plugins/quests/dynamic/observe';
import type { World } from '../plugins/quests/dynamic/schema';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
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
    let gudrun: string;

    const observations = async (): Promise<Observations> =>
        (await handleAdminRequest({ op: 'dq_observations', quest: QUEST })) as Observations;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const spawned = await scene.spawnNpc('rs:sir_pelleas', { x: 3223, y: 3218 });
        const romeo = await scene.spawnNpc('rs:romeo', { x: 3220, y: 3214 });
        // The game's own, in Varrock and no part of the quest's area: a scene leaves the world's imported NPCs out
        await scene.spawnNpc('rs:romeo', { x: 3211, y: 3424 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        pelleas = `npc:${spawned.worldIndex}`;
        gudrun = `npc:${romeo.worldIndex}`;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('answers a knight outside the cast the ordinary way, and records it for the keeper', async () => {
        await player.click(pelleas, 'Talk-to');
        await time.advance(3);
        const said = await talkThrough(player, time, [], 30);
        expect(said).toContain('I believe he has a quest at the moment.');
        expect(said).not.toContain('Gudrun the Patient');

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

    it('moves a cast member to the home the keeper gives them, where the player sees them, and back again', async () => {
        const seenAt = async () => (await player.look()).entities.find(entity => entity.ref === gudrun)?.at;
        const world = async () =>
            (await handleAdminRequest({ op: 'dq_world', quest: QUEST })) as {
                cast: { role: string; standing: unknown; around: string[] }[];
            };

        const [woman] = (await world()).cast;
        expect(woman).toMatchObject({ role: 'woman', standing: { x: 3220, y: 3214, level: 0 } });
        expect(woman.around.length).toBeGreaterThan(0);

        const home = { at: { x: 3228, y: 3222, level: 0 }, radius: 0, reason: 'she waits by the gate' };
        expect(await handleAdminRequest({ op: 'dq_home', quest: QUEST, role: 'woman', home })).toEqual({ errors: [] });
        expect(JSON.parse(readFileSync(worldFile, 'utf8')).homes).toEqual([{ role: 'woman', ...home }]);
        await time.advance(2);
        expect(await seenAt()).toMatchObject({ x: 3228, y: 3222 });
        // Only the cast member the quest's area holds moves: the game's own Romeo stays in Varrock.
        const romeos = scene.world.npcList.filter(npc => npc?.key === 'rs:romeo').map(npc => `${npc.position.x},${npc.position.y}`);
        expect(romeos.sort()).toEqual(['3211,3424', '3228,3222']);
        await time.advance(10);
        expect(await seenAt()).toMatchObject({ x: 3228, y: 3222 });

        const wall = { ...home, at: { x: 3213, y: 3222, level: 0 } };
        expect(
            (await handleAdminRequest({ op: 'dq_home', quest: QUEST, role: 'woman', home: wall })) as { errors: { message: string }[] },
        ).toEqual({
            errors: [expect.objectContaining({ message: expect.stringMatching(/inside one of the quest's areas|nobody can stand/) })],
        });

        expect(await handleAdminRequest({ op: 'dq_home', quest: QUEST, role: 'woman' })).toEqual({ errors: [] });
        await time.advance(2);
        expect(await seenAt()).toMatchObject({ x: 3220, y: 3214 });
    });
});
