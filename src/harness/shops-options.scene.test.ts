import { findItem, widgets } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

const id = (key: string) => findItem(key)!.gameId;

/**
 * The NPC options that were dead until the fourth and fifth reached the server: Shantay's shop and his 5-coin pass
 * (and his jail for an outlaw), Fadli's Shop of Distaste and his bank, the Sawmill operator's Construction supplies.
 */
describe('shops and passes on the NPC options that were dead', () => {
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let shantay: string;
    let fadli: string;
    let sawmill: string;
    const self = () => scene.world.findPlayer(scene.username)!;
    const coins = () => self().inventory.amount(id('rs:coins'));
    const screenTexts = async () =>
        ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text);
    const opened = async (option: string, npc: string): Promise<{ screen: number | null; texts: (string | undefined)[] }> => {
        await player.click(npc, option);
        for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.screen; tick++) {
            await time.advance(1);
        }
        const screen = (await player.look(0)).interfaces.screen;
        const texts = await screenTexts();
        self().interfaceState.closeAllSlots();
        // Let the client settle the close before the next click opens a box
        await time.advance(2);
        return { screen, texts };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: AT, inventory: [{ itemId: id('rs:coins'), amount: 12 }] });
        const spawn = async (key: string, x: number, y: number) =>
            `npc:${(await scene.spawnNpc(key, { x, y }, 'SOUTH', { respawn: false })).worldIndex}`;
        shantay = await spawn('rs:shantay', AT.x + 1, AT.y);
        fadli = await spawn('rs:fadli', AT.x - 1, AT.y);
        sawmill = await spawn('rs:sawmill_operator', AT.x, AT.y + 1);
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("opens Shantay's shop on Trade", async () => {
        expect((await opened('Trade', shantay)).texts).toContain('Shantay Pass Shop');
    });

    it('sells a Shantay pass for 5 coins on Buy-pass, and refuses one to a player without', async () => {
        await player.click(shantay, 'Buy-pass');
        await chat.until('You purchase a Shantay Pass.');
        await time.advance(1);
        await chat.click('Click here to continue');
        expect(self().inventory.has(id('rs:shantay_pass'))).toBe(true);
        expect(coins()).toBe(7);

        await player.click(shantay, 'Buy-pass');
        // The box says what the last one said: wait for the purchase itself first
        for (let tick = 0; tick < 6 && coins() !== 2; tick++) {
            await time.advance(1);
        }
        await chat.until('You purchase a Shantay Pass.');
        await time.advance(1);
        await chat.click('Click here to continue');
        expect(coins()).toBe(2);
        await player.click(shantay, 'Buy-pass');
        await chat.until("Sorry friend, the Shantay Pass is 5 gold coins. You don't seem to have enough money!");
        await time.advance(1);
        await chat.click('Click here to continue');
        expect(coins()).toBe(2);
    });

    it("opens Fadli's Shop of Distaste on Buy, and his Bank", async () => {
        expect((await opened('Buy', fadli)).texts).toContain('Shop of Distaste');
        expect((await opened('Bank', fadli)).screen).toBe((widgets.bank as { screenWidget: { widgetId: number } }).screenWidget.widgetId);
    });

    it("opens the Sawmill operator's Construction supplies on Trade", async () => {
        expect((await opened('Trade', sawmill)).texts).toContain('Construction supplies');
    });

    it('jails a player who calls themself an outlaw, until the fine is paid', async () => {
        self().giveItem({ itemId: id('rs:coins'), amount: 10 });
        await player.click(shantay, 'Talk-to');
        await chat.until('Hello effendi, I am Shantay.');
        await chat.click('Click here to continue');
        await chat.until("I see you're new.");
        await chat.click('Click here to continue');
        await chat.until('What is this place?');
        await chat.click('What is this place?');
        await chat.until('Click here to continue');
        await chat.click('Click here to continue');
        await chat.until('This is the pass of Shantay.');
        await chat.click('Click here to continue');
        await chat.until('Which would you say you were?');
        await chat.click('Click here to continue');
        await chat.until('I am definitely an outlaw, prepare to die!');
        await chat.click('I am definitely an outlaw, prepare to die!');
        // The player's line repeats the option's own text: wait for the box that continues
        for (const line of ['Click here to continue', 'Ha, very funny', 'arrest him!']) {
            await chat.until(line);
            await chat.click('Click here to continue');
        }
        await chat.until("You'll have to stay in there until you pay the fine");
        expect(self().position.x).toBe(3296);
        expect(self().position.y).toBe(3124);
        await chat.click('Click here to continue');
        await chat.until('Yes, okay.');
        const before = coins();
        await chat.click('Yes, okay.');
        for (const line of [
            'Click here to continue',
            'Good, I see that you have come to your senses.',
            'Great Effendi, now please try to keep the peace.',
        ]) {
            await chat.until(line);
            await chat.click('Click here to continue');
        }
        expect(before - coins()).toBe(5);
        expect(self().savedMetadata.shantay).toBe('paid');
    });
});
