import { widgets } from '@engine/config/config-handler';
import { skull } from '@plugins/combat/core/skull';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Scene } from './scene';

/** A skull is counted down every tick for twenty minutes, and nothing its wearer has open may close for that. */
describe('a skulled player', () => {
    it('has the bank stay open', async () => {
        const scene = await Scene.create({ seed: 435 });
        try {
            scene.placePlayer({ at: { x: 3222, y: 3218 } });
            const { player, time } = await scene.begin();
            const self = scene.world.findPlayer(scene.username)!;
            skull(self);
            openBankInterface({ player: self } as Parameters<typeof openBankInterface>[0]);
            await time.advance(6);
            const left = self.savedMetadata.skullTicks!;
            expect((await player.look(0)).interfaces.screen).toBe(widgets.bank.screenWidget.widgetId);
            await time.advance(4);
            expect(self.savedMetadata.skullTicks).toBe(left - 4);
            expect((await player.look(0)).interfaces.screen).toBe(widgets.bank.screenWidget.widgetId);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
});
