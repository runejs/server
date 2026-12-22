import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Wearing an item below its level is refused with the recorded lines: a Slayer item with one of its own, any other with two
 * (level-refusal.ts).
 */
describe.each([
    ['a nose peg at Slayer 1', 'rs:nose_peg', 'Wear', ['You need a Slayer level of 60 to use that item.']],
    [
        'a rune scimitar at Attack 1',
        'rs:rune_scimitar',
        'Wield',
        ['You are not a high enough level to use this item.', 'You need to have an attack level of 40.'],
    ],
])('%s', (_name, key, option, lines) => {
    let scene: Scene;
    let said: string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 439 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [{ itemId: findItem(key)!.gameId, amount: 1 }] });
        const { player, time } = await scene.begin();
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', option);
        const seen: Observation[] = (await time.advance(3)).observations;
        said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused with the recorded lines, and no other', () => {
        expect(said).toEqual(lines);
    });
});
