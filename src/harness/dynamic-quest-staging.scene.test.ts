import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { ContextPack } from '../plugins/quests/dynamic/context';
import { DEFER_BACKOFF_MS, type FrontierRecord } from '../plugins/quests/dynamic/service';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The errand fixture, and beside it a rival quest casting the same NPC, read when the world loads the plugin.
const questRoot = mkdtempSync(join(tmpdir(), 'dq-quests-'));
cpSync(join(__dirname, 'fixtures', 'dynamic-quests', 'errand'), join(questRoot, 'errand'), { recursive: true });
mkdirSync(join(questRoot, 'a_rival', 'beats'), { recursive: true });
writeFileSync(
    join(questRoot, 'a_rival', 'saga.json'),
    JSON.stringify({
        id: 'dq:harness_rival',
        title: 'The Harness Rival',
        questTabId: 34,
        points: 1,
        premise: 'Romeo has a second life, which only starts once a flag nobody sets is set.',
        tone: 'plain',
        inspirations: [],
        rules: [],
        cast: [{ role: 'rival', npc: 'rs:romeo', name: 'Gudrun the Rival', idle: 'Not you again.' }],
        places: [],
        items: [],
        acts: [{ n: 1, title: 'Never', goal: 'Nothing', journal: 'Nothing.' }],
        endings: [{ id: 'never', summary: 'Never.', journal: 'Never.' }],
        journal: { notStarted: 'Nothing to start.' },
        rewards: { text: [], xp: {} },
        budget: { maxBeats: 5 },
    }),
);
writeFileSync(
    join(questRoot, 'a_rival', 'beats', 'rival.json'),
    JSON.stringify([
        {
            id: 'rival_talk',
            entry: { on: { talk: 'rival' }, acts: [0], when: [{ flag: 'rival_awake' }] },
            lines: [{ who: 'npc', text: 'The rival speaks.' }],
            effects: [{ act: 1 }],
        },
    ]),
);
process.env.RUNEJS_DYNAMIC_QUESTS = questRoot;
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * What a game master stages plays at once, and nothing waits forever: a staged beat gives an item it brings in (so it
 * exists from the moment it is staged), using that new item on the cast member reaches a frontier and the beat
 * staged for it plays; a frontier given back comes back to the queue; and an NPC cast in two quests answers for the
 * one whose beat holds, not the first one that has a beat at all.
 */
describe('staging dynamic quest beats on a running server', () => {
    const ERRAND = 'dq:harness_errand';
    const BELL = `${ERRAND}/goat_bell`;
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let romeo: string;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const queued = async (): Promise<FrontierRecord[]> =>
        (await handleAdminRequest({ op: 'dq_frontiers', status: 'queued' })) as FrontierRecord[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const spawned = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        romeo = `npc:${spawned.worldIndex}`;
        chat = new Conversation(player, time);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('answers for the quest whose beat holds, not the rival listed first whose condition does not', async () => {
        // Both quests cast Romeo; the rival, read first, has a talk beat whose condition never holds
        const reload = (await handleAdminRequest({ op: 'dq_reload' })) as { reloaded: string[]; dropped: string[] };
        expect(reload.reloaded).toEqual(['dq:harness_rival', ERRAND]);
        expect(reload.dropped).toEqual([]);
        await player.click(romeo, 'Talk-to');
        const shown = await chat.until('You there. Have you seen a bucket?');
        expect(shown).toContain('Gudrun the Patient');
        expect(shown).not.toContain('Not you again.');
        await chat.click('Click here to continue');
        await chat.until('Why do you need a bucket?');
        await chat.click('Why do you need a bucket?');
        await chat.until('Hmm. Let me think on that. Come back to me in a little while.');
        await chat.click('Click here to continue');
        expect(await queued()).toEqual([expect.objectContaining({ quest: ERRAND })]);
    });

    it('gives an item the staged beat brings in, the moment it is staged', async () => {
        const next = (await handleAdminRequest({ op: 'dq_next' })) as { record: FrontierRecord; context: ContextPack };
        const result = await handleAdminRequest({
            op: 'dq_stage',
            frontier: next.record.id,
            beat: {
                id: 'why_bell',
                entry: next.context.write.entry,
                items: [{ id: 'goat_bell', clone: 'rs:pot', name: 'Goat bell', examine: 'It clanks.', as: "the goats' bell" }],
                lines: [{ who: 'npc', text: 'For the goats. Here, hold their bell while I think.' }],
                effects: [{ give: 'goat_bell' }],
            },
        });
        expect(result).toEqual({ staged: true, beat: 'why_bell', errors: [] });
        expect(findItem(BELL)?.name).toBe('Goat bell');

        await time.advance(1);
        await player.click(romeo, 'Talk-to');
        await chat.until('You there. Have you seen a bucket?');
        await chat.click('Click here to continue');
        await chat.until('Why do you need a bucket?');
        await chat.click('Why do you need a bucket?');
        await chat.until('For the goats. Here, hold their bell while I think.');
        await chat.click('Click here to continue');
        await time.advance(1);
        expect(self().inventory.has(findItem(BELL)!.gameId)).toBe(true);
    });

    it('hears the new item used on the cast member, and plays the beat staged for that', async () => {
        const use = async () => {
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex(findItem(BELL)!.gameId)}`, 'Use');
            await time.advance(1);
            const row = (await player.menuFor(romeo)).menu.find(each => each.target.includes('Romeo') && each.option.startsWith('Use'))!;
            await player.click(romeo, row.option);
            await time.advance(3);
        };
        await use();
        const frontier = (await queued()).find(record => record.frontier.kind === 'trigger' && 'use' in record.frontier.trigger);
        expect(frontier?.frontier).toMatchObject({ trigger: { use: BELL, on: 'woman' } });

        const result = await handleAdminRequest({
            op: 'dq_stage',
            frontier: frontier!.id,
            beat: {
                id: 'bell_rung',
                entry: { on: { use: 'goat_bell', on: 'woman' }, acts: [0] },
                lines: [{ who: 'npc', text: 'Do not ring it in here. The goats will come.' }],
            },
        });
        expect(result).toEqual({ staged: true, beat: 'bell_rung', errors: [] });
        await use();
        await chat.until('Do not ring it in here. The goats will come.');
        await chat.click('Click here to continue');
    });

    it('brings a frontier a game master gave back to the queue again, its reason kept', async () => {
        await player.click(romeo, 'Talk-to');
        await chat.until('You there. Have you seen a bucket?');
        await chat.click('Click here to continue');
        await chat.until('No.');
        await chat.click("I'll find you one.");
        await chat.until('Click here to continue');
        await chat.click('Click here to continue');
        await chat.until('Good. Bring it here.');
        await chat.click('Click here to continue');
        // In act 1 the errand has a talk beat; using the bell has none: a frontier the game master gives back
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(findItem(BELL)!.gameId)}`, 'Use');
        await time.advance(1);
        const row = (await player.menuFor(romeo)).menu.find(each => each.target.includes('Romeo') && each.option.startsWith('Use'))!;
        await player.click(romeo, row.option);
        await time.advance(3);
        const record = (await queued()).find(each => each.frontier.kind === 'trigger' && each.frontier.act === 1)!;
        expect(record).toBeDefined();
        await handleAdminRequest({ op: 'dq_defer', frontier: record.id, reason: 'the bell needs the keeper' });
        expect((await queued()).map(each => each.id)).not.toContain(record.id);

        // Half an hour on: the record is the service's own, so its clock is moved back rather than the world's on
        const deferred = ((await handleAdminRequest({ op: 'dq_frontiers', status: 'deferred' })) as FrontierRecord[]).find(
            each => each.id === record.id,
        )!;
        deferred.deferredAt = Date.now() - DEFER_BACKOFF_MS[0] - 1;
        expect(await queued()).toEqual(
            expect.arrayContaining([expect.objectContaining({ id: record.id, reason: 'deferred earlier: the bell needs the keeper' })]),
        );
        const next = (await handleAdminRequest({ op: 'dq_next' })) as { record: FrontierRecord };
        expect(next.record.id).toBe(record.id);
    });

    it('drops a quest whose folder is gone at a reload: its frontiers leave the queue, its tab entry goes', async () => {
        expect(questMap[ERRAND]).toBeDefined();
        rmSync(join(questRoot, 'errand'), { recursive: true, force: true });
        const reload = (await handleAdminRequest({ op: 'dq_reload' })) as { reloaded: string[]; dropped: string[] };
        expect(reload).toMatchObject({ reloaded: ['dq:harness_rival'], dropped: [ERRAND] });
        expect(questMap[ERRAND]).toBeUndefined();
        expect(questMap['dq:harness_rival']).toBeDefined();
        expect(await handleAdminRequest({ op: 'dq_next' })).toBeNull();
        expect(await handleAdminRequest({ op: 'dq_frontiers' })).toEqual([]);
        const parked = (await handleAdminRequest({ op: 'dq_frontiers', parked: true })) as FrontierRecord[];
        expect(parked.length).toBeGreaterThan(0);
        expect(parked.every(each => each.quest === ERRAND)).toBe(true);
        await expect(handleAdminRequest({ op: 'dq_context', frontier: parked[0].id })).rejects.toThrow(/is not loaded/);
    });
});
