import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Finishing a quest opens its scroll, and when the reward raises a level the level-up box follows once the scroll
 * is closed. The scroll closes from its close button (a hover-only layer the harness used to miss). The level-up
 * box is a chat dialogue, which the client keeps until told otherwise: it used to stay on screen after the server
 * had closed it (walking off) or replaced it (the next conversation), and take that conversation's "Click here to
 * continue".
 */
describe('after a quest is complete', () => {
    const QUEST_SCROLL = 277;
    // Cooking's level-up box; Cook's Assistant's 300 Cooking experience raises level 1 to 4
    const COOKING_LEVEL_UP = 159;
    const SCROLL_CLOSE_BUTTON = (QUEST_SCROLL << 16) | 15;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    type Shown = { screen: number | null; dialogue: number | null };
    let atCompletion: Shown;
    let afterCloseButton: Shown;
    let levelUpShown: boolean;
    let afterWalking: Shown;
    let levelUpUnderConversation: number | null;
    let conversation: string[];
    let conversationEnded: boolean | undefined;

    const shown = async () => {
        const { screen, dialogue: chatDialogue } = (await player.look(0)).interfaces;
        return { screen, dialogue: chatDialogue };
    };
    const chatbox = async () => ((await player.interfaces()).widgets.chatbox ?? []).filter(w => w.text && w.visible);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 21 });
        scene.placePlayer({ at: { x: 3208, y: 3213 }, quests: { 'rs:cooks_assistant': 50 } });
        ({ player, time } = await scene.begin());
        const server = scene.world.findPlayer(scene.username)!;

        server.setQuestProgress('rs:cooks_assistant', 'complete');
        await time.advance(2);
        atCompletion = await shown();

        await player.click(`widget:${SCROLL_CLOSE_BUTTON}`, 'Close');
        await time.advance(1);
        afterCloseButton = await shown();
        levelUpShown = false;
        for (let tick = 0; tick < 4 && !levelUpShown; tick++) {
            await time.advance(1);
            levelUpShown = (await shown()).dialogue === COOKING_LEVEL_UP;
        }

        await player.walkTo(3207, 3213);
        await time.advance(3);
        afterWalking = await shown();

        // The level-up box again, this time still up when a conversation starts
        server.skills.showLevelUpDialogue('cooking', 4);
        await time.advance(1);
        void dialogue([server], [player => [Emote.GENERIC, 'One more thing.'], player => [Emote.GENERIC, 'That was all.']]).then(
            ended => (conversationEnded = ended),
        );
        conversation = [];
        // A chatbox that has just changed is clickable once the client has drawn it again, so click only what
        // stayed the same over a tick
        let previous = '';
        for (let tick = 0; tick < 16 && conversationEnded === undefined; tick++) {
            await time.advance(1);
            if (tick === 0) {
                levelUpUnderConversation = (await shown()).dialogue;
            }
            const lines = await chatbox();
            const current = JSON.stringify(lines.map(line => line.text));
            conversation.push(...lines.map(line => line.text!).filter(text => text !== 'Harness' && !conversation.includes(text)));
            const next = lines.find(line => line.text === 'Click here to continue');
            if (next && current === previous) {
                await player.click(next.ref);
                previous = '';
            } else {
                previous = current;
            }
        }
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('shows the scroll, with no level-up box under it', () => {
        expect(atCompletion).toEqual({ screen: QUEST_SCROLL, dialogue: null });
    });

    it('closes the scroll from its close button, and then shows the level-up box', () => {
        expect(afterCloseButton.screen).toBeNull();
        expect(levelUpShown).toBe(true);
    });

    it('takes the level-up box away when the player walks off', () => {
        expect(afterWalking).toEqual({ screen: null, dialogue: null });
    });

    it('takes a level-up box away when a conversation replaces it', () => {
        expect(levelUpUnderConversation).toBeNull();
    });

    it('plays that conversation through its continue lines', () => {
        expect(conversation).toEqual(expect.arrayContaining(['One more thing.', 'That was all.']));
        expect(conversationEnded).toBe(true);
    });
});
