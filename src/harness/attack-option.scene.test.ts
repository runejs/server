import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** "Attack" is on other players in the Wilderness only, however one comes there or leaves. Death is in pvp.scene.test. */
describe('the Attack option on players', () => {
    const SEED = 143;
    /** Two tiles of open ground north of Edgeville: the last outside the Wilderness, and the first in it. */
    const OUTSIDE = { x: 3090, y: 3519 };
    const INSIDE = { x: 3090, y: 3520 };
    const BESIDE = { x: 3091, y: 3519 };
    const LUMBRIDGE = { x: 3222, y: 3218 };
    const WITHOUT = ['Follow', 'Trade with'];
    const WITH = ['Attack', ...WITHOUT];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let first: Player;
    let other: Player;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: OUTSIDE });
        scene.placeSecondPlayer({ at: BESIDE });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        first = scene.world.findPlayer(scene.username)!;
        other = scene.world.findPlayer(scene.secondUsername)!;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const secondPlayer = async () =>
        (await player.look(5)).entities.find(({ type, name }) => type === 'player' && name?.toLowerCase() === scene.secondUsername)!;
    /** The options on the second player, from the top of the menu down. */
    const offered = async (): Promise<(string | null)[]> =>
        (await player.menuFor((await secondPlayer()).ref)).menu.map(({ option }) => option).filter(option => WITH.includes(option!));
    const walk = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        await player.walkTo(x, y);
        await time.advance(4);
        expect([first.position.x, first.position.y]).toEqual([x, y]);
    };
    const teleport = async (who: Player, { x, y }: { x: number; y: number }): Promise<void> => {
        who.teleport(new Position(x, y, 0));
        await time.advance(3);
    };

    it('comes and goes as one walks over the border, and the others keep their places', async () => {
        expect(await offered()).toEqual(WITHOUT);
        await walk(INSIDE);
        expect(await offered()).toEqual(WITH);
        await walk(OUTSIDE);
        expect(await offered()).toEqual(WITHOUT);
    });

    it('is still refused against one who stands outside', async () => {
        await walk(INSIDE);
        await player.click((await secondPlayer()).ref, 'Attack');
        await time.advance(3);
        expect((await player.look(1)).chat.map(({ text }) => text)).toContain("You can't attack players who aren't in the Wilderness.");
        expect(scene.truth().player.combat.target).toBeNull();
    });

    it('is there after logging in inside, and gone after logging in outside', async () => {
        await scene.relog(time);
        first = scene.world.findPlayer(scene.username)!;
        expect(await offered()).toEqual(WITH);
        await walk(OUTSIDE);
        await scene.relog(time);
        first = scene.world.findPlayer(scene.username)!;
        expect(await offered()).toEqual(WITHOUT);
    }, 120_000);

    it('goes with a teleport out, and comes with one in', async () => {
        await walk(INSIDE);
        await teleport(other, { x: LUMBRIDGE.x + 1, y: LUMBRIDGE.y });
        await teleport(first, LUMBRIDGE);
        expect(await offered()).toEqual(WITHOUT);
        await teleport(other, BESIDE);
        await teleport(first, INSIDE);
        expect(await offered()).toEqual(WITH);
    });

    it('is as it was on leaving a private arena, by its end or by a teleport', async () => {
        await walk(OUTSIDE);
        const arena = openArena(first, { around: new Position(INSIDE.x, INSIDE.y, 0) });
        await time.advance(2);
        first.teleport(new Position(INSIDE.x, INSIDE.y, 0), true, true);
        await time.advance(2);
        expect(arena.open).toBe(true);
        arena.close();
        await time.advance(3);
        expect([first.position.x, first.position.y]).toEqual([OUTSIDE.x, OUTSIDE.y]);
        expect(await offered()).toEqual(WITHOUT);

        await walk(INSIDE);
        const second = openArena(first, { around: first.position });
        await time.advance(2);
        await teleport(first, OUTSIDE);
        expect(second.open).toBe(false);
        expect(await offered()).toEqual(WITHOUT);
    });
});
