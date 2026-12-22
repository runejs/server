import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine } from './talk';
import type { Lockstep } from './time';

/**
 * Two boxes can be open in the chatbox at once: the permanent one (packet 185) and one over it (208), which is the one
 * the client draws. A click goes to the box that is seen: "Click here to continue" in a conversation over an instruction,
 * as on Tutorial Island, used to go to the box beneath, and did nothing.
 */
const BENEATH = 372; // a box of lines with nothing on it to click

describe('a box open over the permanent one in the chatbox', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes the click on its "Click here to continue", and closes', async () => {
        self().interfaceState.openChatOverlayWidget(BENEATH);
        await time.advance(1);
        let answered = false;
        void self()
            .sendMessage('A line in a box over it.', true)
            .then(() => (answered = true));
        await time.advance(2);
        const open = await player.interfaces();
        expect(open.interfaces.chatbox).not.toBeNull();
        expect(open.interfaces.dialogue).toBe(BENEATH);

        const next = dialogueLine(open, 'Click here to continue')!;
        expect(next).toBeDefined();
        await player.click(next.ref);
        await time.advance(2);
        expect((await player.interfaces()).interfaces.chatbox).toBeNull();
        expect(answered).toBe(true);
    });
});
