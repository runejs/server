import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The plugin reads its quests when the world loads it, so the fixture root has to be set before the scene boots.
process.env.RUNEJS_DYNAMIC_QUESTS = join(__dirname, 'fixtures', 'dynamic-quests-duel');
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * A fight in a dynamic quest: a beat's `fight` effect turns the cast member (Romeo, as "Sir Romeo the Bold") into a
 * black knight that attacks the player; beaten, he yields instead of dying, becomes Romeo again, and the `defeat`
 * beat plays.
 */
describe('a duel in a dynamic quest', () => {
    const QUEST = 'dq:harness_duel';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let romeo: string;
    let romeoIndex: number;

    const self = () => scene.world.findPlayer(scene.username)!;
    const npc = () => scene.world.npcList[romeoIndex];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 13 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
        });
        const spawned = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        chat = new Conversation(player, time);
        romeoIndex = spawned.worldIndex;
        romeo = `npc:${romeoIndex}`;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns the cast member into a black knight that attacks', async () => {
        await player.click(romeo, 'Talk-to');
        await chat.through(['Have at you!']);
        await time.advance(1);
        expect(npc().key).toBe('rs:black_knight');
        const options = (await player.menuFor(romeo)).menu.filter(row => row.target.startsWith('Black Knight')).map(row => row.option);
        expect(options).toContain('Attack');
    });

    it('beaten, he yields as himself and the defeat beat plays', async () => {
        await player.click(romeo, 'Attack');
        await chat.until('Enough! I yield.', 200);
        expect(npc()).toBeTruthy();
        expect(npc().key).toBe('rs:romeo');
        expect(npc().skills.hitpoints.level).toBeGreaterThan(0);
        await chat.through([]);
        expect(self().getQuest(QUEST).progress).toBe('complete');
    });
});
