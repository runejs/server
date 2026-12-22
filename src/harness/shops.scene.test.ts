import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The world's shops: Trade on a shopkeeper opens their shop by its 2006 title, and a general store's keeper asks
 * whether they can help and opens it on a yes.
 */
describe('the shops', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let falador: Npc;
    let swords: Npc;

    const shopTitle = async (): Promise<string[]> => {
        for (let tick = 0; tick < 8 && !(await player.look(0)).interfaces.screen; tick++) {
            await time.advance(1);
        }
        return ((await player.interfaces()).widgets.screen ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text!);
    };

    const click = async (npc: Npc, option: string) => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };

    const closeShop = async () => {
        scene.world.findPlayer(scene.username)!.interfaceState.closeAllSlots();
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 52 });
        falador = await scene.spawnNpc('rs:shop_keeper:526', { x: 3220, y: 3222 }, 'SOUTH');
        swords = await scene.spawnNpc('rs:shop_keeper:551', { x: 3224, y: 3222 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("opens the Varrock sword shop on its keeper's Trade", async () => {
        await click(swords, 'Trade');
        expect(await shopTitle()).toContain('Varrock Swordshop.');
        await closeShop();
    });

    it("has the Falador general store's keeper offer help, and open the store on a yes", async () => {
        await click(falador, 'Talk-to');
        const said = await talkThrough(player, time, ['Yes please. What are you selling?']);
        expect(said).toContain('Can I help you at all?');
        expect(said).not.toContain('Take a look.');
        expect(await shopTitle()).toContain('Falador General Store');
    });
});
