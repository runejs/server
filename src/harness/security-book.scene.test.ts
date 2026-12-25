import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The Security book every general store sells, read from cover to cover. */
describe('the Security book', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const shown = async () =>
        ((await player.interfaces()).widgets.screen ?? [])
            .filter(({ visible, text }) => visible && text)
            .sort((a, b) => a.x - b.x || a.y - b.y)
            .map(({ text }) => text)
            .join(' ');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({ at: { x: 3222, y: 3222 } });
        ({ player, time } = await scene.begin());
        self().inventory.clear();
        self().giveItem(gameId('rs:security_book'));
        await player.openTab(3);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens at the password tips, and turns to the Stronghold of Security', async () => {
        await player.click('item:0', 'Read');
        await time.advance(2);
        let read = await shown();
        expect(read).toContain('RuneScape Account Security');
        expect(read).toContain('Password Tips');
        for (let turn = 0; turn < 5 && !read.includes('Stronghold of Security Location'); turn++) {
            await player.click(`widget:${(26 << 16) | 66}`);
            await time.advance(2);
            read = await shown();
        }
        expect(read).toContain('Barbarian Village');
        // Nothing of the years after: OSRS's edition tells of two-factor authentication
        expect(read).not.toMatch(/two-factor|Jagex Account/);
    });
});
