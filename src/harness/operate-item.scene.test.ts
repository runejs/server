import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const EQUIPMENT_TAB = 4;
const SHOW_STATS = 24;

/** Operate on a worn item that does nothing by it: the equipment tab says one thing (on film), the stats screen another. */
describe('operating a worn item', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const chat = async () => (await player.look(0)).chat.map(({ text }) => text);
    /** Picks Operate on the hat. The worn items lie spread over their container: it is found by pointing at it. */
    const operate = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
        for (let y = from.y; y < to.y; y += 14) {
            for (let x = from.x; x < to.x; x += 14) {
                const { menu } = await player.menuAt(x, y);
                if (menu.some(({ option, text }) => option === 'Operate' && text.includes("Chef's hat"))) {
                    await player.menuPick(x, y, 'Operate');
                    await time.advance(2);
                    return;
                }
            }
        }
        throw new Error("The chef's hat is not among the worn items");
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 210 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, equipment: { head: gameId('rs:chef_s_hat') } });
        ({ player, time } = await scene.begin());
        await player.openTab(EQUIPMENT_TAB);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('says in the equipment tab that there is no way to', async () => {
        await operate({ x: 560, y: 210 }, { x: 730, y: 460 });
        expect(await chat()).toContain('There is no way to operate that item.');
    });

    it('says on the stats screen that it cannot be done from there', async () => {
        await player.click(`widget:${(widgets.equipment.widgetId << 16) | SHOW_STATS}`);
        await time.advance(2);
        await operate({ x: 10, y: 10 }, { x: 510, y: 330 });
        expect(await chat()).toContain('You cannot operate that item from this interface.');
    });
});
