import { findItem, findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { PLANK_TYPES } from '@plugins/npcs/varrock/sawmill.constants';
import { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The Varrock sawmill through the client: the operator's own screen in the 435 (403) lists the four woods with their
 * prices, and its Buy buttons turn that many logs into planks for the coins. His words are the OSRS wiki's transcript.
 */
describe('the Varrock sawmill', () => {
    const SCREEN = 403;
    const OAK_ALL = 94;
    const TEAK_ALL = 95;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let operator: string;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.amount(gameId(key));
    const button = (id: number) => `widget:${(SCREEN << 16) | id}`;

    const give = async (items: Record<string, number>) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        for (const [key, amount] of Object.entries(items)) {
            for (let each = 0; each < (key === 'rs:coins' ? 1 : amount); each++) {
                self().giveItem({ itemId: gameId(key), amount: key === 'rs:coins' ? amount : 1 });
            }
        }
        await time.advance(2);
    };

    const screenUp = async (screen = SCREEN) => {
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== screen; tick++) {
            await time.advance(1);
        }
        expect((await player.look(1)).interfaces.screen).toBe(screen);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1337 });
        scene.placePlayer({ at: { x: 3303, y: 3492 } });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        operator = PlayerChannel.find(await player.look(), 'Sawmill operator')!.ref;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is run by the cache NPC that offers Buy-plank, for real logs and planks', () => {
        expect(findNpc('rs:sawmill_operator').gameId).toBe(4250);
        expect(findNpc('rs:sawmill_operator').options).toContain('Buy-plank');
        for (const type of PLANK_TYPES) {
            expect(findItem(type.logs)?.name.toLowerCase()).toContain('logs');
            expect(findItem(type.plank)?.name.toLowerCase()).toContain('plank');
        }
    });

    it('makes five oak planks on Buy 5, and the rest on Buy All, for 250 coins each', async () => {
        await give({ 'rs:coins': 2000, 'rs:oak_logs': 7 });
        await player.click(operator, 'Buy-plank');
        await screenUp();
        const shown = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text);
        expect(shown).toContain('What wood do you want converting to planks?');
        await player.click(button(110));
        await time.advance(2);
        expect([count('rs:oak_plank'), count('rs:oak_logs'), count('rs:coins')]).toEqual([5, 2, 750]);
        await player.click(operator, 'Buy-plank');
        await screenUp();
        await player.click(button(OAK_ALL));
        await time.advance(2);
        expect([count('rs:oak_plank'), count('rs:oak_logs'), count('rs:coins')]).toEqual([7, 0, 250]);
    });

    it('asks how many on Buy X', async () => {
        await give({ 'rs:coins': 2000, 'rs:logs': 6 });
        await player.click(operator, 'Buy-plank');
        await screenUp();
        await player.click(button(102));
        await time.advance(1);
        self().numericInputEvent.next(4);
        await time.advance(2);
        expect([count('rs:plank'), count('rs:logs'), count('rs:coins')]).toEqual([4, 2, 1600]);
    });

    it('makes none when the coins do not cover them all, or there are no such logs', async () => {
        await give({ 'rs:coins': 250, 'rs:logs': 10 });
        await player.click(operator, 'Buy-plank');
        await screenUp();
        await player.click(button(103));
        await chat.until("Those planks cost 1000 coins. You don't have enough money for all of them.");
        expect([count('rs:plank'), count('rs:logs'), count('rs:coins')]).toEqual([0, 10, 250]);
        await give({ 'rs:coins': 5000 });
        await player.click(operator, 'Buy-plank');
        await screenUp();
        await player.click(button(TEAK_ALL));
        await chat.until("You'll need to bring me some more logs.");
        expect(count('rs:coins')).toBe(5000);
    });

    it('offers planks, the housing supplies or neither when talked to', async () => {
        await give({});
        await player.click(operator, 'Talk-to');
        expect((await chat.through(["I'm good, thanks."])).join(' ')).toContain(
            "You'll struggle to find quality planks anywhere but here!",
        );
        await player.click(operator, 'Talk-to');
        const greeting = (await chat.through(['Yes, please make me some planks.'])).join(' ');
        expect(greeting).toContain('I can make planks from wood, oak, teak and mahogany logs.');
        await screenUp();
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        await player.click(operator, 'Talk-to');
        expect((await chat.through(['Can I buy some housing supplies?'])).join(' ')).toContain('Of course!');
        await screenUp(300);
    });
});
