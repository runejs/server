import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The plugin reads its quests when the world loads it, so the fixture root has to be set before the scene boots.
process.env.RUNEJS_DYNAMIC_QUESTS = join(__dirname, 'fixtures', 'dynamic-quests-boss');
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * A boss fight started by a quest beat: Romeo sends the player against his champion, the builder's data-driven Sir
 * Mordred, in an arena of his own. Won, the player is brought back and Romeo, who sent them, speaks the defeat beat.
 */
describe('a quest beat that starts a boss fight', () => {
    const QUEST = 'dq:harness_boss';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let romeoIndex: number;

    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 23 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        const spawned = await scene.spawnNpc('rs:romeo', { x: 3223, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        chat = new Conversation(player, time);
        romeoIndex = spawned.worldIndex;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('fades the player into an arena facing Sir Mordred', async () => {
        await player.click(`npc:${romeoIndex}`, 'Talk-to');
        await chat.through(['Bring him on.']);
        await time.advance(12);
        expect(self().arena?.open).toBe(true);
        const mordred = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'Sir Mordred');
        expect(mordred).toBeDefined();
    });

    it('won, brings the player back and Romeo speaks the defeat beat', async () => {
        // Mordred calls two renegade knights at a third of his hitpoints; the player fights whoever is left until
        // Mordred falls.
        for (let round = 0; round < 40 && self().arena?.open; round++) {
            const foes = (await player.look(10)).entities.filter(
                entity => entity.type === 'npc' && (entity.name === 'Sir Mordred' || entity.name === 'Renegade Knight'),
            );
            const target = foes.find(entity => entity.name === 'Sir Mordred') ?? foes[0];
            if (target) {
                await player.click(target.ref, 'Attack').catch(() => undefined);
            }
            await time.advance(10);
        }

        await chat.until('You beat Sir Mordred?', 60);
        expect(self().arena).toBeFalsy();
        await chat.through([]);
        expect(self().getQuest(QUEST).progress).toBe('complete');
    });
});
