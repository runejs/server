import { sortActionHooks } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { actionHookMap } from '@engine/plugins/loader';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { Mood } from '@plugins/quests/mesanim';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * A quest that speaks through somebody with talk of their own: the forester of McGrubor's Wood, and a quest put in for this scene.
 * The quest answers alone, and he answers himself where no quest does. His answer is a message in the chat, which would be seen
 * beside a quest's: one box would cover another at once.
 */
describe('a quest and an ordinary talk on one NPC', () => {
    const QUEST = 'test:forestry';
    const OWN = "He doesn't seem interested in talking to you.";

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let forester: Npc;
    let loaded: typeof actionHookMap.npc_interaction;
    const self = () => scene.world.findPlayer(scene.username)!;

    const questTalk = async ({ player: talker, npc }: NpcInteractionAction): Promise<void> => {
        await dialogue([talker, { npc, key: 'forester' }], [forester => [Mood.neutral, `The quest speaks.`]]);
    };
    const chat = async (): Promise<string[]> => (await player.look(0)).chat.map(({ text }) => text);
    /** What is said for one click: in boxes, and how many times his own message came. */
    const talkTo = async (): Promise<{ boxes: string; own: number }> => {
        const count = async () => (await chat()).filter(text => text === OWN).length;
        const before = await count();
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === forester.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        await time.advance(5);
        const boxes = await talkThrough(player, time, [], 20);
        return { boxes, own: (await count()) - before };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 51 });
        loaded = actionHookMap.npc_interaction;
        forester = await scene.spawnNpc('rs:forester:231', { x: 3224, y: 3218 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        actionHookMap.npc_interaction = loaded;
        await scene?.destroy();
    });

    it('answers himself with no quest', async () => {
        expect(await talkTo()).toEqual({ boxes: '', own: 1 });
    });

    it('leaves it to the quest while it is under way', async () => {
        const [underWay] = classicTalkHooks('rs:forester:231', QUEST, questTalk);
        actionHookMap.npc_interaction = sortActionHooks([...loaded!, underWay]);
        self().getQuest(QUEST).progress = 10;
        const { boxes, own } = await talkTo();
        expect(boxes).toContain('The quest speaks.');
        expect(own).toBe(0);
    });

    it('answers himself again when the quest passes', async () => {
        self().getQuest(QUEST).progress = 0;
        expect(await talkTo()).toEqual({ boxes: '', own: 1 });
    });
});
