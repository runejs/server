import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { AXE_OVERLAY } from '@plugins/minigames/duel-arena/screens';
import { earn, keptOf, pointsOf } from '@plugins/minigames/mage-training-arena/points';
import { sendTo, things } from '@plugins/random-events/core/rooms';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { fillPack } from './util/full-pack';
import { quester } from './util/quester';

/**
 * The ways out of the Mage Training Arena's rooms but by their portals: "you will be teleported to the entrance and have any items that you may use in
 * the room removed" (Jagex's manual, article 2334, 9 December 2006).
 */
describe("the ways out of the arena's rooms", () => {
    const ENTRANCE = [3363, 3300, 0];
    const COINS = 'rs:coins:8890';
    const PORTALS = {
        theatre: { id: 10778, x: 3363, y: 3315, from: { x: 3363, y: 3312 } },
        playground: { id: 10780, x: 3363, y: 3321, from: { x: 3363, y: 3318 } },
        graveyard: { id: 10781, x: 3366, y: 3318, from: { x: 3364, y: 3318 } },
    };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (): number[] => {
        const { x, y, level } = q.me().position;
        return [x, y, level];
    };
    const overlay = async (): Promise<number> => (await player.interfaces()).interfaces.walkable ?? -1;
    const inBank = (): number => q.me().bank.amount(gameId('rs:coins'));
    const enters = async ({ id, x, y, from }: (typeof PORTALS)[keyof typeof PORTALS]): Promise<void> => {
        await q.goTo(from);
        await q.clicks(id, { x, y }, 'Enter');
        await q.until(() => at()[1] > 9000);
        await time.advance(2);
        expect(at()[1]).toBeGreaterThan(9000);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2335, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: PORTALS.theatre.from, skills: { magic: 40, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        q.give({ 'rs:progress_hat': 1, 'rs:basket': 1 });
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has one who logs out in the Playground at the entrance, paid once, without what is of the room', async () => {
        await enters(PORTALS.playground);
        keptOf(q.me()).coins = 57;
        q.give({ [COINS]: 300, 'rs:emerald:6896': 2 });
        const before = inBank();
        await scene.relog(time);
        await time.advance(3);
        expect(at()).toEqual(ENTRANCE);
        expect([q.held(COINS), q.held('rs:emerald:6896'), q.held('rs:progress_hat')]).toEqual([0, 0, 1]);
        expect([inBank() - before, keptOf(q.me()).coins]).toEqual([57, 0]);
        expect(await overlay()).toBe(AXE_OVERLAY);
        // And not again at the next
        await scene.relog(time);
        await time.advance(3);
        expect(inBank() - before).toBe(57);
    }, 400_000);

    it('costs who logs out as they die in the Graveyard their ten points all the same, once', async () => {
        earn(q.me(), 'graveyard', 25);
        await enters(PORTALS.graveyard);
        q.give({ 'rs:banana': 3 });
        q.me().skills.setHitpoints(0);
        await scene.relog(time);
        await time.advance(3);
        expect(at()).toEqual(ENTRANCE);
        expect(pointsOf(q.me()).graveyard).toBe(15);
        expect(q.me().skills.get('hitpoints').level).toBe(50);
        expect([q.held('rs:banana'), q.held('rs:progress_hat')]).toEqual([0, 1]);
    }, 300_000);

    it('empties a basket of the bananas put into it there', async () => {
        await enters(PORTALS.graveyard);
        q.give({ 'rs:banana': 5 });
        await q.clicksItem('rs:basket', 'Fill');
        await time.advance(2);
        expect([q.held('rs:bananas_5'), q.held('rs:banana')]).toEqual([1, 0]);
        await q.goTo(PORTALS.graveyard.from);
        expect([q.held('rs:bananas_5'), q.held('rs:basket')]).toEqual([0, 1]);
    }, 200_000);

    it('has a random event bring one back to the entrance, and its gift with them', async () => {
        await enters(PORTALS.theatre);
        fillPack(q.me());
        // An event of the scene's own, for what the real ones give and ask is not this scene's
        sendTo(
            q.me(),
            {
                key: 'scene-room',
                lands: new Position(3222, 3222, 0),
                plays: async stay => {
                    await stay.ticks(2);
                    return things({ itemId: gameId('rs:bronze_dagger'), amount: 1 });
                },
            },
            q.me().position,
        );
        await q.until(() => at()[1] === ENTRANCE[1], 20);
        await time.advance(3);
        expect(at()).toEqual(ENTRANCE);
        expect(await overlay()).toBe(AXE_OVERLAY);
        const { mods } = q.me().instance.getTileModifications(q.me().position);
        expect(mods.worldItems.map(({ itemId }) => itemId)).toEqual([gameId('rs:bronze_dagger')]);
        q.me().inventory.clear();
        q.give({ 'rs:progress_hat': 1 });
    }, 200_000);

    it('has nobody stay in a room who did not come by its portal', async () => {
        await enters(PORTALS.theatre);
        const stood = q.me().position.copy();
        await q.goTo(PORTALS.theatre.from);
        q.me().teleport(stood);
        await time.advance(3);
        expect(at()).toEqual(ENTRANCE);
        expect(await overlay()).toBe(AXE_OVERLAY);
    }, 200_000);

    it('pays one who is in the Playground when the server stops, and keeps their points', async () => {
        await enters(PORTALS.playground);
        const me = q.me();
        earn(me, 'alchemist', 7);
        keptOf(me).coins = 12;
        const [before, points] = [inBank(), pointsOf(me).alchemist];
        scene.world.shutdown();
        expect([me.bank.amount(gameId('rs:coins')) - before, keptOf(me).coins, pointsOf(me).alchemist]).toEqual([12, 0, points]);
    }, 200_000);
});
