import { findShop, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The Shantay Pass, played where it stands: the gate guard and the gate take a pass and hand out a disclaimer after the
 * poster's warning, the way back is free, the cell's door brings Shantay about the fine and opens once it is paid, and
 * his chest opens the bank (Lost City 377's shantay_pass.rs2 and shantay_chest.rs2, the OSRS wiki's transcripts).
 */
describe('the Shantay Pass', () => {
    const NORTH = new Position(3304, 3119, 0);
    const GATE = 'object:4031@3302,3116';
    const CELL_DOOR = 'object:2692@3297,3124';
    const BRAVE = "Yeah, that poster doesn't scare me!";
    const OVER = 'Desert effect is now over.';
    const FINE = 'If you want to be let out, you have to pay a fine of five gold. Do you want to pay now?';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let guard: string;
    let messages: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.amount(gameId(key));
    const said = () => messages.mock.calls.map(([text]) => String(text));
    const at = () => [self().position.x, self().position.y];

    const stand = async (position: Position, items: Record<string, number> = {}) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        for (const [key, amount] of Object.entries(items)) {
            self().giveItem({ itemId: gameId(key), amount });
        }
        self().teleport(position);
        await time.advance(3);
        messages.mockClear();
    };

    /** Continues through every box until one of `options` is offered or the talk ends, and says what was shown. */
    const readOn = async (maxTicks = 40): Promise<string> => {
        const seen: string[] = [];
        let last = '';
        let quiet = 0;
        for (let tick = 0; tick < maxTicks && quiet < 3; tick++) {
            const shown = await chat.text();
            const text = shown.join(' ');
            if (text && text !== last) {
                // A box just drawn is not clickable until the client has drawn it once more
                last = text;
                quiet = 0;
                seen.push(text);
                await time.advance(1);
            } else if (shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                last = '';
            } else if (text) {
                break;
            } else {
                quiet += seen.length > 0 ? 1 : 0;
                await time.advance(1);
            }
        }
        return seen.join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        guard = `npc:${(await scene.spawnNpc('rs:shantay_guard:838', { x: 3303, y: 3118 }, 'SOUTH', { respawn: false })).worldIndex}`;
        await scene.spawnNpc('rs:shantay', { x: 3301, y: 3123 }, 'SOUTH', { respawn: false });
        scene.placePlayer({ at: { x: NORTH.x, y: NORTH.y } });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
        messages = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        messages.mockRestore();
        await scene.destroy();
    });

    it('has the gate guard turn away a player without a pass, and wish a good day to one going nowhere', async () => {
        await stand(NORTH);
        await player.click(guard, 'Talk-to');
        expect(await readOn()).toContain('Hello there! What can I do for you?');
        await chat.click("I'd like to go into the desert please.");
        expect(await readOn()).toContain(
            "You'll need a Shantay pass to go through the gate into the desert. See Shantay, he'll sell you one for a very reasonable price.",
        );
        await player.click(guard, 'Talk-to');
        await readOn();
        await chat.click('Nothing thanks.');
        expect(await readOn()).toContain('Okay then, have a nice day.');
        expect(at()[1]).toBeGreaterThan(3116);
    });

    it('takes one pass through the gate after the warning, gives a disclaimer, and lets the player back for free', async () => {
        await stand(NORTH, { 'rs:shantay_pass': 3 });
        await player.click(GATE, 'Go-through');
        const warning = await readOn();
        expect(warning).toContain('There is a large poster on the wall near the gateway. It reads:');
        expect(warning).toContain(
            'Do not enter if you are afraid of dying. Beware of high temperatures, sand storms, robbers, and slavers.',
        );
        expect(warning).toContain(
            'No responsibility is taken by Shantay if anything bad should happen to you in any circumstances whatsoever.',
        );
        // The menu under its own heading
        expect(warning).toContain('Go into Desert?');
        await chat.click(BRAVE);
        const shown = await readOn();
        expect(shown).toContain('Can I see your Shantay Desert Pass please.');
        expect(shown).toContain('You hand over a Shantay Pass.');
        expect(shown).toContain("Here, have a disclaimer... It means that Shantay isn't responsible if you die in the desert.");
        await time.advance(4);
        expect(at()).toEqual([3304, 3115]);
        expect(said()).toContain('You go through the gate.');
        // Lost City 377 begins the heat beyond the gate: it does not end on the way in
        expect(said()).not.toContain(OVER);
        expect(count('rs:shantay_pass')).toBe(2);
        expect(count('rs:shantay_disclaimer')).toBe(1);

        await player.click(GATE, 'Go-through');
        await time.advance(5);
        expect(at()[1]).toBe(3118);
        expect(said()).toContain(OVER);
        expect(count('rs:shantay_pass')).toBe(2);

        // Carrying the disclaimer, there is no poster to read
        await player.click(guard, 'Talk-to');
        await readOn();
        await chat.click("I'd like to go into the desert please.");
        const again = await readOn();
        expect(again).not.toContain('poster');
        expect(again).not.toContain('disclaimer');
        await time.advance(4);
        expect(at()).toEqual([3304, 3115]);
        expect(count('rs:shantay_pass')).toBe(1);
    });

    it('lets a player with second thoughts stay, pass in hand', async () => {
        await stand(NORTH, { 'rs:shantay_pass': 1 });
        await player.click(GATE, 'Go-through');
        await readOn();
        await chat.click("No, I'm having serious second thoughts now.");
        await time.advance(4);
        expect(at()[1]).toBeGreaterThan(3116);
        expect(count('rs:shantay_pass')).toBe(1);
        await player.click(GATE, 'Look-at');
        expect(await readOn()).toContain('Despite this warning lots of people seem to pass through the gate.');
    });

    it("reads the disclaimer, and opens the bank from Shantay's chest", async () => {
        await stand(new Position(3308, 3121, 0), { 'rs:shantay_disclaimer': 1 });
        await player.click('item:0', 'Read');
        // The whole warning in one box
        expect((await chat.until('*** Shantay Disclaimer ***')).join(' ')).toContain('sand storms, and slavers.');
        const read = await readOn();
        expect(read).toContain('*** Shantay Disclaimer ***');
        expect(read).toContain('No responsibility is taken by Shantay if anything bad happens to you under any circumstances.');
        await player.click('object:2693@3309,3120', 'Open');
        expect(await readOn()).toContain('This chest is used by Shantay and his men.');
        await time.advance(1);
        expect((await player.look(1)).interfaces.screen).toBe(
            (widgets.bank as { screenWidget: { widgetId: number } }).screenWidget.widgetId,
        );
    });

    it("keeps a jailed player behind the cell's door until the fine is paid, then opens it", async () => {
        await stand(new Position(3296, 3124, 0), { 'rs:coins': 12 });
        self().savedMetadata.shantay = 'jailed';
        await player.click(CELL_DOOR, 'Open');
        expect(await readOn()).toContain(FINE);
        expect(said()).toEqual(expect.arrayContaining(['This door is locked.', 'Shantay saunters over to talk with you.']));
        // Refused, then "Yes, okay.": the fine itself, not the bank
        await chat.click("No thanks, you're not having my money.");
        expect(await readOn()).toContain('Will you pay the five gold pieces?');
        await chat.click('Yes, okay.');
        expect(await readOn()).toContain('Great Effendi, now please try to keep the peace.');
        expect(count('rs:coins')).toBe(7);
        expect(said()).toContain('Shantay unlocks the door to the cell.');
        await player.click(CELL_DOOR, 'Open');
        await time.advance(6);
        expect(at()).toEqual([3298, 3124]);
    });

    it('scolds a player who got out without paying, once', async () => {
        await stand(new Position(3299, 3124, 0));
        self().savedMetadata.shantay = 'jailed';
        await player.click(CELL_DOOR, 'Open');
        expect(await readOn()).toContain('You should be in jail!');
        expect(self().savedMetadata.shantay).toBe('talked');
    });

    it('ships a player who dares him to Port Sarim, with no word of their own', async () => {
        await stand(new Position(3296, 3124, 0));
        self().savedMetadata.shantay = 'jailed';
        await player.click(CELL_DOOR, 'Open');
        await readOn();
        await chat.click("No thanks, you're not having my money.");
        await readOn();
        await chat.click('No, do your worst!');
        const parting = await readOn();
        expect(parting).not.toContain('No, do your worst! Click');
        // One box: between two there would be a "Click here to continue"
        expect(parting).toContain(
            "You are to be transported to a maximum security prison in Port Sarim. I hope you've learnt an important lesson from this.",
        );
        await time.advance(2);
        expect(at()).toEqual([3017, 3182]);
        delete self().savedMetadata.shantay;
    });

    it('stocks rope and pays seven tenths of an item, and will not sell a pass there is no room for', async () => {
        const shop = findShop('rs:shantays_shop')!;
        expect(shop.container.amount(gameId('rs:rope'))).toBe(20);
        expect(shop.buyRate).toBe(0.7);
        await stand(new Position(3302, 3121, 0), { 'rs:coins': 50 });
        for (let slot = 0; slot < 27; slot++) {
            self().giveItem(gameId('rs:logs'));
        }
        await time.advance(1);
        const shantay = scene.world.findNpcsByKey('rs:shantay')[0];
        await player.click(`npc:${shantay.worldIndex}`, 'Buy-pass');
        expect(await readOn()).toContain("Sorry friend, you'll need more inventory space to buy a pass.");
        expect(count('rs:coins')).toBe(50);
    });

    it('drops his paper only in a talk open ten ticks, and then one time in 128', async () => {
        await stand(new Position(3302, 3121, 0));
        const { randomBetween } = jest.requireActual<typeof rng>('@engine/util/rng');
        const rolls: number[] = [];
        const roll = jest.spyOn(rng, 'randomBetween').mockImplementation((low, high) => {
            if (low === 1 && high === 128) {
                rolls.push(scene.world.currentTick);
                return 1;
            }
            return randomBetween(low, high);
        });
        const shantay = `npc:${scene.world.findNpcsByKey('rs:shantay')[0].worldIndex}`;
        try {
            // Closed at once: no roll
            await player.click(shantay, 'Talk-to');
            await time.advance(3);
            self().interfaceState.closeAllSlots();
            await time.advance(12);
            expect(rolls).toEqual([]);
            await player.click(shantay, 'Talk-to');
            await time.advance(14);
            expect(rolls).toHaveLength(1);
            expect(said()).toEqual(["Something drops out of Shantay's pocket onto the floor.", 'It looks like a piece of paper.']);
        } finally {
            roll.mockRestore();
            self().interfaceState.closeAllSlots();
        }
    });
});
