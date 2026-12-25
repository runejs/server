import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Ernest the Chicken's end cut short: the player logs out after the coins are told of, and before the scroll. */
describe('Ernest’s coins', () => {
    const QUEST = 'rs:ernest_the_chicken';
    const PARTS = ['rs:pressure_gauge', 'rs:rubber_tube', 'rs:oil_can'];
    const COINS_LINE = 'Ernest hands you 300 coins.';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const held = (key: string) => server().inventory.amount(id(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 300, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 3110, y: 3364, level: 2 },
            quests: { [QUEST]: 2 },
            inventory: PARTS.map(part => ({ itemId: id(part), amount: 1 })),
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('are had once, and the quest is done, by a player who logs out before the scroll', async () => {
        const told: string[] = [];
        const send = server().sendMessage.bind(server());
        jest.spyOn(server(), 'sendMessage').mockImplementation((message, ...rest) => {
            told.push(String(message));
            return send(message, ...rest);
        });
        const oddenstein = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === 'Professor Oddenstein')!;
        await clickInView(player, time, oddenstein.ref, 'Talk-to');
        for (let tries = 0; tries < 6 && !told.includes(COINS_LINE); tries++) {
            await talkThrough(player, time, [], 30);
        }
        expect(told).toContain(COINS_LINE);
        // Not yet: the scroll is still to come
        expect([server().getQuest(QUEST).complete, held('rs:coins')]).toEqual([false, 0]);

        await scene.relog(time);
        await time.advance(3);
        expect([server().getQuest(QUEST).complete, held('rs:coins'), server().getQuestPoints()]).toEqual([true, 300, 4]);
        expect(PARTS.map(held)).toEqual([0, 0, 0]);

        await scene.relog(time);
        await time.advance(3);
        expect(held('rs:coins')).toBe(300);
    }, 240_000);
});
