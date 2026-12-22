import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Wearing an item below its level is refused with OSRS's recorded line (plans/server/review/combat-slayer-monsters.md
 * SM-ITM-REQ-2: "You need a Slayer level of 60 to use that item.", r227 #75), its pattern for every skill: "an" before
 * a skill that starts with a vowel.
 */
describe.each([
    ['a nose peg at Slayer 1', 'rs:nose_peg', 'Wear', 'You need a Slayer level of 60 to use that item.'],
    ['a rune scimitar at Attack 1', 'rs:rune_scimitar', 'Wield', 'You need an Attack level of 40 to use that item.'],
])('%s', (_name, key, option, line) => {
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

    it('is refused with the recorded line', () => {
        expect(said).toContain(line);
    });
});
