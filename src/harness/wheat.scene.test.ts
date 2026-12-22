import { PlayerChannel } from './player';
import { Scene } from './scene';
import { gameId } from '@engine/config/item-keys';

/**
 * Picking wheat in the field by Mill Lane Mill: the crop yields grain a tick later, and the player is free to
 * walk once it has. This is the step that used to answer "[debug] see issue #417" and leave the player stuck.
 */
describe('picking wheat', () => {
    const SEED = 17;
    const FIELD = { x: 3163, y: 3295 };

    let scene: Scene;
    let player: PlayerChannel;
    let wheatRef: string | null;
    let gained: Awaited<ReturnType<Awaited<ReturnType<Scene['begin']>>['time']['until']>>;
    let chat: string[];
    let serverInventory: Array<{ itemId: number; amount: number } | null>;
    let pickedAt: { x: number; y: number };
    let before: { x: number; y: number };
    let after: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: FIELD });
        const begun = await scene.begin();
        player = begun.player;

        const wheat = PlayerChannel.find(await player.look(3), 'Wheat', 'Pick');
        wheatRef = wheat?.ref ?? null;
        await player.click(wheatRef!, 'Pick');
        gained = await begun.time.until({ observation: 'inventory.gained', where: { name: 'Grain' }, maxTicks: 6 });
        chat = (await player.look(0)).chat.map(line => line.text);
        serverInventory = scene.truth().player.inventory;

        const { x, y } = scene.world.findPlayer(scene.username)!.position;
        pickedAt = { x, y };
        const seen = (await player.look(0)).self.position;
        before = { x: seen.x, y: seen.y };
        await player.walkTo(before.x, before.y - 1);
        await begun.time.advance(3);
        after = (await player.look(0)).self.position;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('stands next to wheat that offers Pick', () => {
        expect(wheatRef).not.toBeNull();
    });

    it('receives grain within a few ticks', () => {
        expect(gained.matched).toBe(true);
    });

    it('stands on the tile the wheat was on, on the client and the server alike', () => {
        expect(wheatRef?.split('@')[1]).toBe(`${before.x},${before.y}`);
        expect(pickedAt).toEqual(before);
    });

    it('is told what it picked', () => {
        expect(chat).toContain('You pick some grain.');
    });

    it('holds the grain server-side too', () => {
        expect(serverInventory.some(item => item?.itemId === gameId('rs:grain'))).toBe(true);
    });

    it('can walk away afterwards', () => {
        expect(after).not.toEqual(before);
    });
});
