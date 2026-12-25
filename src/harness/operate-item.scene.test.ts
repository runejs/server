import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const INVENTORY_TAB = 3;
const EQUIPMENT_TAB = 4;
const SHOW_STATS = 24;

/** Operate on a worn item that does nothing by it: the equipment tab says one thing (on film), the stats screen another. */
describe('operating a worn item', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const chat = async () => (await player.look(0)).chat.map(({ text }) => text);
    /** Picks Operate on a worn item. They lie spread over their container: it is found by pointing at it. */
    const operate = async (from: { x: number; y: number }, to: { x: number; y: number }, worn = "Chef's hat") => {
        for (let y = from.y; y < to.y; y += 14) {
            for (let x = from.x; x < to.x; x += 14) {
                const { menu } = await player.menuAt(x, y);
                if (menu.some(({ option, text }) => option === 'Operate' && text.includes(worn))) {
                    await player.menuPick(x, y, 'Operate');
                    await time.advance(2);
                    return;
                }
            }
        }
        throw new Error(`${worn} is not among the worn items`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 210 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            equipment: { head: gameId('rs:chef_s_hat') },
            skills: { cooking: 99 },
            inventory: [gameId('rs:cooking_cape')],
        });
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

    it('raises the skill of a skillcape to 100, as putting it on does', async () => {
        const { cooking } = scene.world.findPlayer(scene.username)!.skills;
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click('item:0', 'Wear');
        await time.advance(2);
        expect(cooking.level).toBe(100);
        expect((await player.look(0)).skills.cooking.level).toBe(100);
        // Worn off
        cooking.level = 99;
        await player.openTab(EQUIPMENT_TAB);
        await time.advance(1);
        const before = (await chat()).length;
        await operate({ x: 560, y: 210 }, { x: 730, y: 460 }, 'Cooking cape');
        expect(cooking.level).toBe(100);
        expect((await chat()).slice(before)).toEqual([]);
    });

    it('says on the stats screen that it cannot be done from there', async () => {
        await player.click(`widget:${(widgets.equipment.widgetId << 16) | SHOW_STATS}`);
        await time.advance(2);
        await operate({ x: 10, y: 10 }, { x: 510, y: 330 });
        expect(await chat()).toContain('You cannot operate that item from this interface.');
    });
});
