import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { SentToPlayer } from './util/sent';

const chat = (observations: Observation[]): string[] =>
    observations.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));

/** One of each way a sign has of saying something: a signpost, a chat line, a box and a scroll (OSRS recordings, SIGNS.md). */
describe('signs', () => {
    const SIGNPOST_SCREEN = 135;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: SentToPlayer;
    let talk: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const use = async (at: { x: number; y: number }, objectId: number, option: string): Promise<Observation[]> => {
        self().teleport(new Position(at.x, at.y, 0));
        await time.advance(3);
        const sign = (await player.look(4)).entities.find(({ type, id }) => type === 'object' && id === objectId)!;
        await player.click(sign.ref, option);
        return (await time.advance(4)).observations;
    };
    const screen = async () => {
        const { screen: open } = (await player.look(0)).interfaces;
        const texts = ((await player.interfaces()).widgets.screen ?? [])
            .filter(({ visible, text }) => visible && text)
            .map(({ text }) => text);
        return { open, texts };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3 });
        scene.placePlayer({ at: { x: 3236, y: 3227 } });
        ({ player, time } = await scene.begin());
        sent = new SentToPlayer(self(), scene.world);
        talk = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the four arms of the one by Lumbridge bridge, the camera turned north until the player walks', async () => {
        await use({ x: 3236, y: 3228 }, 18493, 'Read');
        expect((await screen()).open).toBe(SIGNPOST_SCREEN);
        const shown = Object.fromEntries(((await player.interfaces()).widgets.screen ?? []).map(({ ref, text }) => [ref, text]));
        const textOf = (slot: number) => shown[`widget:${(SIGNPOST_SCREEN << 16) | slot}`];
        // Each arm's heading, which the cache has, with its text in the slot under it
        expect([2, 6, 7, 11].map(textOf)).toEqual(['To the NORTH', 'To the EAST', 'To the SOUTH', 'To the WEST']);
        expect([3, 8, 9, 12].map(textOf)).toEqual([
            "Head north towards Fred's farm and the windmill.",
            'Cross the bridge and head east to Al Kharid or north to Varrock.',
            'South to the swamps of Lumbridge.',
            'West to the Lumbridge Castle and Draynor Village. Beware the goblins!',
        ]);
        const { x, y } = self().position;
        expect(sent.cameras.map(({ kind, x: cx, y: cy, height, base, scale }) => [kind, cx, cy, height, base, scale])).toEqual([
            ['move', x, y - 6, 1500, 2, 10],
            ['look', x, y + 3, 450, 2, 10],
        ]);
        const resets = sent.cameraResets.length;
        await player.clickMinimap(x + 1, y - 4);
        await time.advance(3);
        expect(sent.cameraResets.length).toBe(resets + 1);
        expect((await screen()).open).toBeNull();
    });

    it("has Bank PINs on Falador's boards and a warning by the swamp caves, on a scroll", async () => {
        await use({ x: 3009, y: 3355 }, 11756, 'Read');
        expect((await screen()).texts).toContain('But remember, KEEP YOUR PIN SECRET!');
        self().interfaceState.closeAllSlots();
        await use({ x: 3167, y: 3171 }, 15566, 'Read');
        expect((await screen()).texts.join(' ')).toContain('Naked flames may cause an explosion!');
        self().interfaceState.closeAllSlots();
    });

    it('warns of mudskippers in a box', async () => {
        await use({ x: 2997, y: 3129 }, 10090, 'Read');
        expect(await talk.text()).toEqual(expect.arrayContaining(['Mudskipper Point.', 'WARNING!', 'BEWARE OF THE MUDSKIPPERS!']));
        self().interfaceState.closeAllSlots();
    });

    it("finds nothing in the Dwarven Mine's carts", async () => {
        expect(chat(await use({ x: 3018, y: 9846 }, 6045, 'Search'))).toContain('You search the cart but find nothing.');
    });
});
