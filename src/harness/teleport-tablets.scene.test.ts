import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * A teleport tablet broken (plans/server/review/combat-hits.md TT-2..TT-5, recorded 6 of 6): 4069 and its sound (965)
 * on the click, 4071 with 678 two ticks on, the arrival two after that; the tablet used up. Past level 20 Wilderness it
 * is refused with the spell's words, and kept.
 */
const VARROCK_TABLET = 'rs:varrock_teleport';

describe('a Varrock teleport tablet broken in Lumbridge', () => {
    let scene: Scene;
    let seen: Observation[];
    let tabletsLeft: number;
    let at: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 457 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [{ itemId: findItem(VARROCK_TABLET)!.gameId, amount: 1 }] });
        const { player, time } = await scene.begin();
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Break');
        seen = (await time.advance(7)).observations;
        const me = scene.world.findPlayer(scene.username)!;
        tabletsLeft = me.inventory.amount(findItem(VARROCK_TABLET)!.gameId);
        at = scene.truth().player.position;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('smashes it, draws the magic in two ticks on, and arrives two after that', () => {
        const smash = seen.find(o => o.type === 'self.animation' && o.id === 4069)!.tick;
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === 965 && Number(o.delay) === 15 && o.tick === smash)).toBe(
            true,
        );
        expect(seen.find(o => o.type === 'self.animation' && o.id === 4071)!.tick).toBe(smash + 2);
        expect(seen.find(o => o.type === 'self.graphic' && o.id === 678)!.tick).toBe(smash + 2);
        const moved = seen.find(o => o.type === 'self.moved' && Math.abs((o.to as { y: number }).y - 3218) > 100)!;
        expect(moved.tick).toBe(smash + 4);
        expect(at.y).toBeGreaterThan(3400);
        expect(tabletsLeft).toBe(0);
    });
});

describe('a teleport tablet past level 20 Wilderness', () => {
    let scene: Scene;
    let said: string[];
    let tabletsLeft: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 461 });
        scene.placePlayer({ at: { x: 3100, y: 3680 }, inventory: [{ itemId: findItem(VARROCK_TABLET)!.gameId, amount: 1 }] });
        const { player, time } = await scene.begin();
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Break');
        said = (await time.advance(4)).observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        tabletsLeft = scene.world.findPlayer(scene.username)!.inventory.amount(findItem(VARROCK_TABLET)!.gameId);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is refused with the spell's words, and kept", () => {
        expect(said).toEqual(
            expect.arrayContaining([
                'A mysterious force blocks your teleport spell!',
                "You can't use this teleport after level 20 wilderness.",
            ]),
        );
        expect(tabletsLeft).toBe(1);
    });
});

/** The Watchtower's landing has no way out while its quest is not built: its tablet goes nowhere, as its spell does. */
describe('a Watchtower teleport tablet broken in Lumbridge', () => {
    const WATCHTOWER_TABLET = 'rs:watchtower_t_port';
    const START = { x: 3222, y: 3218 };
    let scene: Scene;
    let said: string[];
    let tabletsLeft: number;
    let at: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 607 });
        scene.placePlayer({ at: START, inventory: [{ itemId: findItem(WATCHTOWER_TABLET)!.gameId, amount: 1 }] });
        const { player, time } = await scene.begin();
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Break');
        said = (await time.advance(8)).observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        tabletsLeft = scene.world.findPlayer(scene.username)!.inventory.amount(findItem(WATCHTOWER_TABLET)!.gameId);
        at = scene.truth().player.position;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused, kept, and leaves the player where they are', () => {
        expect(tabletsLeft).toBe(1);
        expect(at).toEqual(expect.objectContaining(START));
        expect(said).toContain('You need to complete Watch Tower to use this tablet.');
    });
});
