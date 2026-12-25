import { unhandledActions } from '@engine/action/unhandled';
import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import { Scene } from './scene';

/** A button of an interface nothing answers, and an item that offers Wield but has no equipment data. */
describe('clicking what nothing handles', () => {
    const NO_INTERFACE = 9999;
    const DWARVEN_BATTLEAXE = 5056;
    let scene: Scene;
    let said: string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [DWARVEN_BATTLEAXE] });
        const { player, time } = await scene.begin();
        await time.advance(3);
        const seen: Observation[] = [];
        const self = scene.world.findPlayer(scene.username)!;
        // No client has such an interface to click
        void self.actionPipeline.call('button', self, NO_INTERFACE, 1);
        seen.push(...(await time.advance(3)).observations);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Wield');
        seen.push(...(await time.advance(3)).observations);
        said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("shows the player no developer's line", () => {
        expect(said).toEqual(['Nothing interesting happens.']);
    });

    it('puts both in the catalogue of what is missing', () => {
        const missing = unhandledActions.ranked().map(({ kind, target }) => `${kind} ${target}`);
        expect(missing).toContain(`button ${NO_INTERFACE}:1`);
        expect(missing).toContain(`item ${findItem(DWARVEN_BATTLEAXE)!.key}`);
    });
});
