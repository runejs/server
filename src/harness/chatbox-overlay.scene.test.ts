import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine } from './talk';
import type { Lockstep } from './time';

/**
 * Two boxes for the chatbox: the permanent one (packet 185), an instruction of Tutorial Island's say, and one over it (208), a
 * conversation. The server keeps the permanent one off the client while another is up, and gives it back after. Should a client have both
 * all the same, the click goes to the one it draws: "Click here to continue" used to go to the one beneath, and did nothing.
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

    /** Opens a box over the permanent one, and says whether it has been continued. */
    const openOver = async (): Promise<() => boolean> => {
        let answered = false;
        void self()
            .sendMessage('A line in a box over it.', true)
            .then(() => (answered = true));
        await time.advance(2);
        return () => answered;
    };
    const continueIt = async (): Promise<void> => {
        await player.click(dialogueLine(await player.interfaces(), 'Click here to continue')!.ref);
        await time.advance(2);
    };

    it('has the permanent one off the client meanwhile, and back once it is continued', async () => {
        self().interfaceState.openChatOverlayWidget(BENEATH);
        await time.advance(1);
        expect((await player.interfaces()).interfaces.dialogue).toBe(BENEATH);
        const answered = await openOver();
        expect((await player.interfaces()).interfaces).toMatchObject({ chatbox: expect.any(Number), dialogue: null });
        await continueIt();
        expect(answered()).toBe(true);
        expect((await player.interfaces()).interfaces).toMatchObject({ chatbox: null, dialogue: BENEATH });
    });

    it('takes the click on its "Click here to continue" with both on the client, and closes', async () => {
        const answered = await openOver();
        self().outgoingPackets.showChatDialogue(BENEATH);
        await time.advance(1);
        expect((await player.interfaces()).interfaces).toMatchObject({ chatbox: expect.any(Number), dialogue: BENEATH });
        await continueIt();
        expect(answered()).toBe(true);
        expect((await player.interfaces()).interfaces.chatbox).toBeNull();
    });
});
