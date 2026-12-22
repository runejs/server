import { widgets } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Falador's east bank, whose booths are another object (11758) than Varrock's and Al Kharid's. */
describe("Falador's bank booths", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 106 });
        scene.placePlayer({ at: { x: 3012, y: 3356 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('open the bank', async () => {
        const booth = (await player.look(12)).entities.find(
            entity => entity.name === 'Bank booth' && entity.options?.includes('Use-quickly'),
        )!;
        await clickInView(player, time, booth.ref, 'Use-quickly');
        await time.advance(10);
        expect((await player.interfaces()).interfaces.screen).toBe(widgets.bank.screenWidget.widgetId);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    });
});
