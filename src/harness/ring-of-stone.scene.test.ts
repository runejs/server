import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The ring of stone through the client: a rock until the wearer does anything but talk (Jagex, 2 November 2006). */
describe('the ring of stone', () => {
    const ROCK = 2626;
    const PANEL = 375;
    const UNMORPH = 5;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const looks = async () => [me().savedMetadata.npcTransformation, (await player.look(0)).interfaces.tabArea];
    const ring = () => me().getEquippedItem('ring')?.itemId;
    const putOn = async () => {
        if (ring()) {
            me().unequipItem('ring');
        }
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId('rs:ring_of_stone'))}`, 'Wear');
        await time.advance(2);
        expect(await looks()).toEqual([ROCK, PANEL]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 6583 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [{ itemId: gameId('rs:ring_of_stone'), amount: 1 }] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('makes a rock of the wearer, who may talk', async () => {
        await putOn();
        await player.say('hello');
        await time.advance(3);
        expect(await looks()).toEqual([ROCK, PANEL]);
    });

    it('lets go when they walk, and stays on', async () => {
        await player.walkTo(3222, 3221);
        await time.advance(4);
        expect(await looks()).toEqual([undefined, null]);
        expect([me().position.y, ring()]).toEqual([3221, gameId('rs:ring_of_stone')]);
    });

    it('lets go by Unmorph', async () => {
        await putOn();
        await player.click(`widget:${(PANEL << 16) | UNMORPH}`);
        await time.advance(2);
        expect(await looks()).toEqual([undefined, null]);
    });

    it('is not in the save of one who logs out', async () => {
        await putOn();
        const wearer = me();
        wearer.logout();
        expect(wearer.savedMetadata.npcTransformation).toBeUndefined();
    });
});
