import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, talkUntil } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/** The Blue Moon Inn's cook, who sells a cabbage for two coins. */
describe("the Blue Moon Inn's cook", () => {
    const COOK = 'rs:blue_moon_inn_charlie';
    const COINS = 'rs:coins';
    const BUYS = `Alright I'll buy a cabbage.`;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1965 });
        const at = { x: 3230, y: 3400 };
        scene.placePlayer({ at });
        await scene.spawnNpc(COOK, { x: at.x + 1, y: at.y }, 'SOUTH', { respawn: false });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes two coins for a cabbage, wherever they have been put in the pack while he asked', async () => {
        q.give({ [COINS]: 1000 });
        const cook = scene.world.npcList.find(npc => npc?.exists && npc.key === COOK)!;
        await player.click(`npc:${cook.worldIndex}`, 'Talk-to');
        await talkUntil(player, time, interfaces => dialogueLine(interfaces, BUYS) !== undefined, ['Can you sell me any food?'], 60);
        const { inventory } = q.me();
        const slot = inventory.findIndex(gameId(COINS));
        // As a drag in the pack has it, which closes no box
        q.me().interrupt('item');
        inventory.swap(slot, 20);
        await player.click(dialogueLine(await player.interfaces(), BUYS)!.ref);
        await talkUntil(player, time, () => q.held('rs:cabbage') === 1, [], 40);
        expect([q.held(COINS), q.held('rs:cabbage'), inventory.findIndex(gameId(COINS))]).toEqual([998, 1, 20]);
    }, 120_000);
});
