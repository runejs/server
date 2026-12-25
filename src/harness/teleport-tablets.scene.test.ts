import { findItem } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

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

/** The Watchtower's goes where its spell does, and locks with it once Watchtower is on the server. */
describe('a Watchtower teleport tablet broken in Lumbridge', () => {
    const WATCHTOWER_TABLET = 'rs:watchtower_t_port';
    const START = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const tabletsLeft = () => self().inventory.amount(findItem(WATCHTOWER_TABLET)!.gameId);
    const breakOne = async () => {
        await player.click('item:0', 'Break');
        const { observations } = await time.advance(8);
        return observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 607 });
        scene.placePlayer({ at: START, inventory: [{ itemId: findItem(WATCHTOWER_TABLET)!.gameId, amount: 1 }] });
        ({ player, time } = await scene.begin());
        await player.openTab(3);
        await time.advance(1);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused and kept while Watchtower is on the server and not done', async () => {
        questMap['rs:watch_tower'] = { id: 'rs:watch_tower' } as Quest;
        try {
            expect(await breakOne()).toContain('You need to complete Watch Tower to use this tablet.');
        } finally {
            delete questMap['rs:watch_tower'];
        }
        expect(tabletsLeft()).toBe(1);
        expect(self().position).toMatchObject(START);
    });

    it('takes the player there while the server has no such quest', async () => {
        await breakOne();
        expect(tabletsLeft()).toBe(0);
        const { x, y, level } = self().position;
        expect(level).toBe(2);
        // Within two tiles of the middle, as its spell
        expect(Math.max(Math.abs(x - 2933), Math.abs(y - 4713))).toBeLessThanOrEqual(2);
    });
});
