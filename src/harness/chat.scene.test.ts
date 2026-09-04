import { PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * Saying something is typing it and pressing Enter; the game then shows it in the chatbox the way it does for
 * any player.
 */
describe('saying something in public chat', () => {
    const SEED = 5;
    const LINE = 'hello from the harness';

    let scene: Scene;
    let player: PlayerChannel;
    let chat: Awaited<ReturnType<PlayerChannel['look']>>['chat'];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const begun = await scene.begin();
        player = begun.player;
        await player.say(LINE);
        await begun.time.advance(3);
        chat = (await player.look(1)).chat;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it("appears in the chatbox under the player's name", () => {
        const line = chat.find(entry => entry.text.toLowerCase() === LINE);
        expect(line?.name?.toLowerCase()).toContain('harness');
    });
});
