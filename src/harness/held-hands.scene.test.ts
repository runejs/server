import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * What a player carries, clicked while a script holds them: nothing is eaten, put on, dropped or used, as Lost City 377 has it
 * (OpHeldHandler.ts). A stun is no such hold, and a box is answered and a tab opened in either.
 */
describe('things in the pack clicked while held', () => {
    const AT = { x: 3222, y: 3222 };
    const TICKS = 6;
    const BREAD = 'rs:bread';
    const SWORD = 'rs:bronze_sword';
    const [EATEN, WORN] = ['item:0', 'item:1'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let me: Player;

    const has = (key: string) => me.inventory.has(gameId(key));
    const wears = (key: string) => me.isItemEquipped(gameId(key));
    const carries = async () => {
        me.inventory.clear();
        me.equipment.clear();
        me.giveItem(BREAD);
        me.giveItem(SWORD);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 50 } });
        scene.removeNpcsInView(AT);
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
        await player.openTab(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['eaten', EATEN, 'Eat', () => !has(BREAD)],
        ['dropped', EATEN, 'Drop', () => !has(BREAD)],
        ['put on', WORN, 'Wield', () => wears(SWORD)],
    ] as const)('are not %s in any tick of a script, and are after it', async (_, item, option, isDone) => {
        await carries();
        void me.delayManager.applyDelay(TICKS);
        // A click comes to the server after the tick it is made in, so the last of them would be there once the hold is over
        for (let tick = 1; tick < TICKS; tick++) {
            await player.click(item, option);
            await time.advance(1);
            expect([me.delayManager.isDelayed(), isDone()]).toEqual([true, false]);
        }
        await time.advance(3);
        expect(me.delayManager.isDelayed()).toBe(false);
        expect(isDone()).toBe(false);
        await player.click(item, option);
        await time.advance(2);
        expect(isDone()).toBe(true);
    });

    it('are eaten in a stun', async () => {
        await carries();
        void me.delayManager.applyStun(TICKS);
        await player.click(EATEN, 'Eat');
        await time.advance(2);
        expect(me.delayManager.holdsFeet()).toBe(true);
        expect(has(BREAD)).toBe(false);
    });

    it('leave a box to be answered and a tab to be opened', async () => {
        await carries();
        const talk = dialogue([me], [player => [Mood.happy, 'My hands are full.']]);
        const said = new Conversation(player, time);
        await said.until('My hands are full.');
        void me.delayManager.applyDelay(TICKS);
        await player.openTab(4);
        await said.click('Click here to continue');
        await time.advance(1);
        expect(me.delayManager.isDelayed()).toBe(true);
        await expect(talk).resolves.toBe(true);
        await player.openTab(3);
    });
});
