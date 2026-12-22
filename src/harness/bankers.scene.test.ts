import { widgets } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Bankers behind their booths, in the world's own banks: spoken to, and asked for the bank, across the counter. */
describe('bankers behind the counter', () => {
    const BANKS: [name: string, x: number, y: number][] = [
        ["Varrock's west", 3185, 3440],
        ["Varrock's east", 3254, 3420],
        ["Falador's east", 3013, 3355],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const click = async (option: string): Promise<void> => {
        const banker = (await player.look(12)).entities.find(entity => entity.name === 'Banker' && entity.options?.includes(option))!;
        await clickInView(player, time, banker.ref, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3185, y: 3440 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(BANKS)('answer in %s bank', async (_, x, y) => {
        self().teleport(self().position.copy().setX(x).setY(y));
        await time.advance(3);
        await click('Talk-to');
        expect(await talkThrough(player, time, [], 14)).toContain('Good day');
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        await click('Bank');
        await time.advance(12);
        expect((await player.interfaces()).interfaces.screen).toBe(widgets.bank.screenWidget.widgetId);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    });
});
