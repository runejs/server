import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Coal put in a truck at the mine west of the river, and taken out at the depot in Seers' Village. */
describe('the coal trucks', () => {
    const TRUCK = 2114;
    /** Beside a truck at the mine, and beside one at the depot. */
    const MINE = { x: 2577, y: 3488 };
    const DEPOT = { x: 2696, y: 3503 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const coal = (): number => self().inventory.amount(gameId('rs:coal'));
    const lastLine = async (): Promise<string> => (await player.look(0)).chat.at(-1)?.text ?? '';

    const goTo = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const fill = async (item: string, amount: number): Promise<void> => {
        self().inventory.clear();
        for (let i = 0; i < amount; i++) {
            self().giveItem(item);
        }
        await player.openTab(3);
        await time.advance(1);
    };
    const truck = async (): Promise<string> => {
        const { x, y } = self().position;
        const near = (at: { x: number; y: number }) => Math.abs(at.x - x) + Math.abs(at.y - y);
        const [nearest] = (await player.look(12)).entities
            .filter(entity => entity.type === 'object' && entity.id === TRUCK)
            .sort((a, b) => near(a.at) - near(b.at));
        return nearest.ref;
    };
    const use = async (): Promise<string> => {
        const ref = await truck();
        await player.click(`item:${self().inventory.items.findIndex(Boolean)}`, 'Use');
        await time.advance(1);
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
        await time.advance(8);
        return lastLine();
    };
    const remove = async (): Promise<string> => {
        await clickInView(player, time, await truck(), 'Remove-coal');
        await time.advance(8);
        return lastLine();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83 });
        scene.placePlayer({ at: MINE });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('take coal at the mine, and nothing else', async () => {
        await fill('rs:iron_ore', 1);
        expect(await use()).toBe("The coal truck isn't meant to transport that.");
        await fill('rs:coal', 28);
        expect(await use()).toBe('You put the coal in the truck.');
        expect(coal()).toBe(0);
    });

    it('give it back at the depot over the river, also to a player who has logged out between', async () => {
        await goTo(DEPOT);
        await scene.relog(time);
        await time.advance(2);
        await fill('rs:bread', 8);
        expect(await remove()).toBe('You remove some of the coal from the truck.');
        expect(coal()).toBe(20);
        expect(await remove()).toBe('You do not have enough inventory space!');
        await fill('rs:bread', 0);
        expect(await remove()).toBe('You remove the coal from the truck.');
        expect(coal()).toBe(8);
        expect(await remove()).toBe('There is no coal left in the truck.');
    });

    it('hold 120 pieces', async () => {
        await goTo(MINE);
        for (let load = 0; load < 4; load++) {
            await fill('rs:coal', 28);
            expect(await use()).toBe('You put the coal in the truck.');
        }
        await fill('rs:coal', 28);
        expect(await use()).toBe('You put some of the coal in the truck.');
        expect(coal()).toBe(20);
        expect(await use()).toBe('The coal truck is full.');
        await clickInView(player, time, await truck(), 'Investigate');
        expect(await talkThrough(player, time, [], 40)).toContain('There is currently 120 coal in the truck.');
    });
});
