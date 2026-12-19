import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { ContextPack } from '../plugins/quests/dynamic/context';
import type { FrontierRecord } from '../plugins/quests/dynamic/service';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The plugin reads its quests when the world loads it, so the fixture root has to be set before the scene boots.
process.env.RUNEJS_DYNAMIC_QUESTS = join(__dirname, 'fixtures', 'dynamic-quests');
// Frontiers and staged beats go to a folder of the scene's own, not the server's.
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * A dynamic quest played through the real client: the fixture `errand` quest (Romeo, cast as "Gudrun the Patient")
 * from its first line to its completion, through an option nobody has written, the act it starts, an item used on
 * the cast member, and the journal the player's own path wrote.
 */
describe('playing a dynamic quest', () => {
    const QUEST = 'dq:harness_errand';
    const QUEST_TAB = 2;
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let gudrun: string;
    let chat: Conversation;

    const progress = () => scene.world.findPlayer(scene.username)!.getQuest(QUEST).progress;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [findItem('rs:bucket')!.gameId] });
        const spawned = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        gudrun = `npc:${spawned.worldIndex}`;
        chat = new Conversation(player, time);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens with the cast name and the first beat', async () => {
        await player.click(gudrun, 'Talk-to');
        const shown = await chat.until('You there. Have you seen a bucket?');
        expect(shown).toContain('Gudrun the Patient');
    });

    it('offers the beat options, and an option nobody has written yet gets the frontier line', async () => {
        await chat.click('Click here to continue');
        const options = await chat.until('Why do you need a bucket?');
        expect(options).toEqual(expect.arrayContaining(["I'll find you one.", 'Why do you need a bucket?', 'No.']));

        await chat.click('Why do you need a bucket?');
        await chat.until('Hmm. Let me think on that. Come back to me in a little while.');
        await chat.click('Click here to continue');
        expect(progress()).toBe(0);
    });

    it('hands the frontier to a game master, and plays the beat it stages when the player asks again', async () => {
        const next = (await handleAdminRequest({ op: 'dq_next' })) as { record: FrontierRecord; context: ContextPack };
        expect(next.record.frontier).toEqual({ quest: QUEST, kind: 'option', beat: 'ask', option: 'why' });
        expect(next.context.write.entry).toEqual({ after: { beat: 'ask', option: 'why' } });
        expect(next.context.frontier.optionText).toBe('Why do you need a bucket?');
        expect(next.context.bosses.map(boss => boss.id)).toContain('boss:sir_mordred');

        const result = await handleAdminRequest({
            op: 'dq_stage',
            frontier: next.record.id,
            beat: {
                id: 'why_bucket',
                entry: next.context.write.entry,
                lines: [{ who: 'npc', emote: 'SAD', text: 'My old one has a hole in it. The goats drink from the bottom.' }],
                options: [
                    { id: 'help', text: "I'll find you one.", goto: 'agreed' },
                    { id: 'no', text: 'Goats?', end: true },
                ],
            },
        });
        expect(result).toEqual({ staged: true, beat: 'why_bucket', errors: [] });

        const hail = await time.advance(1);
        expect(JSON.stringify(hail)).toContain('Gudrun the Patient would like another word with you.');

        await player.click(gudrun, 'Talk-to');
        await chat.until('You there. Have you seen a bucket?');
        await chat.click('Click here to continue');
        await chat.until('Why do you need a bucket?');
        await chat.click('Why do you need a bucket?');
        await chat.until('My old one has a hole in it. The goats drink from the bottom.');
        await chat.click('Click here to continue');
        await chat.until('Goats?');
        await chat.click('Goats?');
        expect(progress()).toBe(0);
    });

    it('starts the quest when the player agrees', async () => {
        await player.click(gudrun, 'Talk-to');
        await chat.until('You there. Have you seen a bucket?');
        await chat.click('Click here to continue');
        await chat.until("I'll find you one.");
        await chat.click("I'll find you one.");
        await chat.until('Click here to continue');
        expect(await chat.text()).toContain("I'll find you one.");
        await chat.click('Click here to continue');
        await chat.until('Good. Bring it here.');
        await chat.click('Click here to continue');
        expect(progress()).toBe(1);
    });

    it('answers the next talk from the act the player is in', async () => {
        await player.click(gudrun, 'Talk-to');
        await chat.until('Well? Where is my bucket?');
        await chat.click('Click here to continue');
    });

    it('completes when the bucket is used on the cast member, showing and giving the pot', async () => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const menu = await player.menuFor(gudrun);
        const use = menu.menu.find(row => row.target.includes('Romeo') && row.option.startsWith('Use'));
        expect(use).toBeDefined();
        await player.click(gudrun, use!.option);

        await chat.until('You hand Gudrun the bucket. She gives you her old pot.');
        const pictured = (await player.interfaces()).widgets.chatbox?.find(widget => widget.itemId !== undefined && widget.visible);
        expect(pictured?.itemId).toBe(findItem('rs:pot')!.gameId);
        await chat.click('Click here to continue');
        await time.advance(1);

        const inventory = scene.world.findPlayer(scene.username)!.inventory;
        expect(inventory.has(findItem('rs:pot')!.gameId)).toBe(true);
        expect(inventory.has(findItem('rs:bucket')!.gameId)).toBe(false);
        expect(progress()).toBe('complete');
    });

    it('names its quest-tab line and writes the journal from the beats the player played', async () => {
        await player.openTab(QUEST_TAB);
        await time.advance(2);
        const tab = (await player.interfaces()).widgets.tabArea ?? [];
        const line = tab.find(widget => widget.text === 'The Harness Errand');
        expect(line).toBeDefined();

        // The fixture borrows a line far down the list (140, clear of the classic quests): scrolled to first
        await player.scroll(line!.ref);
        await time.advance(1);
        await player.click(line!.ref);
        await time.advance(2);
        const journal = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '').join(' ');
        expect(journal).toContain('Gudrun asked me for a bucket.');
        expect(journal).toContain('I gave Gudrun a bucket for her pot.');
        expect(journal).toContain('QUEST COMPLETE!');
    });
});
