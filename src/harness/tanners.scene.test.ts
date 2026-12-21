import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The tanners through the client: the 435's tanning screen (324) filled in and answering as OSRS is recorded to
 * (cap3276 at Ellis, cap1846 at Sbott), and what Ellis, the Crafting Guild's Tanner, Sbott and the Leatherworker say.
 */
describe('the tanners', () => {
    const SCREEN = 324;
    const [TAN_ALL, TAN_X, TAN_5, TAN_1] = [124, 132, 140, 148];
    const [SOFT, HARD, SNAKE, BLACK] = [0, 1, 3, 7];
    const SAY = 'What would you like to say?';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let messages: jest.SpyInstance;
    const npcs: Record<string, string> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.amount(gameId(key));
    const said = () => messages.mock.calls.map(([text]) => String(text));
    const button = (row: number, hide: number) => `widget:${(SCREEN << 16) | (row + hide)}`;

    const carry = async (items: Record<string, number> = {}) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        for (const [key, amount] of Object.entries(items)) {
            for (let each = 0; each < (key === 'rs:coins' ? 1 : amount); each++) {
                self().giveItem({ itemId: gameId(key), amount: key === 'rs:coins' ? amount : 1 });
            }
        }
        await time.advance(2);
        messages.mockClear();
    };

    const screenTexts = async (): Promise<string[]> => {
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SCREEN; tick++) {
            await time.advance(1);
        }
        expect((await player.look(1)).interfaces.screen).toBe(SCREEN);
        return ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.text).map(widget => widget.text!);
    };

    /** What is said on the way through the choices, menus with their own heading included. */
    const talk = async (npc: string, choices: string[], maxTicks = 80): Promise<string> => {
        await player.click(npcs[npc], 'Talk-to');
        const left = [...choices];
        const seen: string[] = [];
        let last = '';
        let quiet = 0;
        for (let tick = 0; tick < maxTicks && quiet < 3; tick++) {
            const shown = await chat.text();
            const text = shown.join(' ');
            if (text && text !== last) {
                last = text;
                quiet = 0;
                seen.push(text);
                await time.advance(1);
            } else if (shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                last = '';
            } else if (text) {
                await chat.click(left.shift()!);
                last = '';
            } else {
                quiet += seen.length > 0 ? 1 : 0;
                await time.advance(1);
            }
        }
        expect(left).toEqual([]);
        return seen.join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 92 });
        const spawn = async (key: string, x: number, y: number) =>
            `npc:${(await scene.spawnNpc(key, { x, y }, 'SOUTH', { respawn: false })).worldIndex}`;
        npcs.ellis = await spawn('rs:ellis', 3221, 3220);
        npcs.tanner = await spawn('rs:tanner', 3223, 3220);
        npcs.sbott = await spawn('rs:sbott', 3221, 3216);
        npcs.leatherworker = await spawn('rs:leatherworker', 3223, 3216);
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
        messages = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        messages.mockRestore();
        await scene.destroy();
    });

    it('fills in the tanning screen as recorded, dearer at Sbott, and tans every hide on Tan All', async () => {
        await carry({ 'rs:coins': 100, 'rs:cowhide': 13 });
        const colours = jest.spyOn(self().outgoingPackets, 'updateWidgetColor');
        await player.click(npcs.ellis, 'Trade');
        const texts = await screenTexts();
        expect(texts.filter(text => /coins$/.test(text))).toEqual(
            ['1', '3', '20', '15', '20', '20', '20', '20'].map(cost => `${cost} coins`),
        );
        expect(texts).toEqual(
            expect.arrayContaining([
                'Soft leather',
                'Hard leather',
                'Snakeskin',
                "Green d'hide",
                "Blue d'hide",
                "Red d'hide",
                "Black d'hide",
            ]),
        );
        // Blue for the hides carried, red for those not
        const colourOf = (child: number) => colours.mock.calls.find(([, id]) => id === child)?.[2];
        expect([colourOf(108 + SOFT), colourOf(108 + HARD), colourOf(108 + BLACK)]).toEqual([0x33f, 0x33f, 0x7c00]);
        colours.mockRestore();
        await player.click(button(TAN_ALL, SOFT));
        await time.advance(2);
        expect([count('rs:leather'), count('rs:cowhide'), count('rs:coins')]).toEqual([13, 0, 87]);
        expect(said()).toEqual(['The tanner tans 13 cowhides for you.']);
        expect((await player.look(1)).interfaces.screen ?? null).toBeNull();

        await carry({ 'rs:coins': 100, 'rs:black_dragonhide': 2 });
        await player.click(npcs.sbott, 'Trade');
        expect((await screenTexts()).filter(text => /coins$/.test(text))).toEqual(
            ['2', '5', '45', '25', '45', '45', '45', '45'].map(cost => `${cost} coins`),
        );
        await player.click(button(TAN_1, BLACK));
        await time.advance(2);
        expect([count('rs:black_d_leather'), count('rs:black_dragonhide'), count('rs:coins')]).toEqual([1, 1, 55]);
        expect(said()).toEqual(['The tanner tans your black dragonhide.']);
    });

    it('tans what the coins cover, says what they do not, and asks how many on Tan X', async () => {
        await carry({ 'rs:coins': 7, 'rs:cowhide': 6 });
        await player.click(npcs.tanner, 'Trade');
        await screenTexts();
        await player.click(button(TAN_5, HARD));
        await time.advance(2);
        expect([count('rs:hard_leather'), count('rs:cowhide'), count('rs:coins')]).toEqual([2, 4, 1]);
        expect(said()).toEqual(['The tanner tans 2 cowhides for you.', "You haven't got enough coins to pay for more hard leather."]);
        messages.mockClear();
        await player.click(npcs.tanner, 'Trade');
        await screenTexts();
        await player.click(button(TAN_1, HARD));
        await time.advance(2);
        expect(said()).toEqual(["You haven't got enough coins to pay for hard leather."]);

        // No hides of the kind: Lost City's lines, and none for a snake hide, which no source has a line for
        await carry({ 'rs:coins': 50 });
        for (const [hide, line] of [
            [HARD, ["You don't have any cowhide to tan."]],
            [BLACK, ["You don't have any dragonhides to tan."]],
            [SNAKE, []],
        ] as const) {
            messages.mockClear();
            await player.click(npcs.tanner, 'Trade');
            await screenTexts();
            await player.click(button(TAN_ALL, hide));
            await time.advance(2);
            expect(said()).toEqual(line);
        }

        await carry({ 'rs:coins': 50, 'rs:cowhide': 6 });
        await player.click(npcs.tanner, 'Trade');
        await screenTexts();
        await player.click(button(TAN_X, SOFT));
        await time.advance(1);
        self().numericInputEvent.next(4);
        await time.advance(2);
        expect([count('rs:leather'), count('rs:cowhide'), count('rs:coins')]).toEqual([4, 2, 46]);
    });

    it('has Ellis and the Tanner offer to tan the hides brought them, or tell of leather', async () => {
        await carry({ 'rs:cowhide': 2 });
        const offered = await talk('ellis', ['No thanks.']);
        expect(offered).toContain('I see you have brought me some hides. Would you like me to tan them for you?');
        expect(offered).toContain(SAY);
        expect(offered).toContain('Very well, sir, as you wish.');
        await carry({ 'rs:cowhide': 1 });
        expect(await talk('ellis', ['Yes please.'])).toContain('I see you have brought me a hide.');
        await screenTexts();
        await carry();
        expect(await talk('tanner', ['Leather is rather weak stuff.'])).toContain('I can also tan snake hides and dragonhides,');
    });

    it('has a tanner take hides handed over, and nothing else', async () => {
        await carry({ 'rs:cowhide': 1, 'rs:leather': 1, 'rs:bucket': 1 });
        const use = async (slot: number) => {
            await player.click(`item:${slot}`, 'Use');
            await player.click(npcs.ellis);
        };
        await use(0);
        await screenTexts();
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        await use(1);
        await chat.until('Er... I have no use for that, I make the stuff!');
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        await use(2);
        await chat.until('Er... Thanks, but no thanks!');
    });

    it('has Sbott defend his prices', async () => {
        await carry();
        const without = await talk('sbott', ['Why are you so expensive?']);
        expect(without).toContain('Snakeskins - 25 gp per hide');
        expect(without).toContain("Fair enough. I can't tan what you don't bring me.");
        await carry({ 'rs:cowhide': 1 });
        const withHide = await talk('sbott', ['Why are you so expensive?', "No thanks, I'm not interested."]);
        expect(withHide).toContain("Okay; you change your mind, you come see me. I'm your guy!");
    });

    it('has the Leatherworker explain each leather, and tan for a player with hides', async () => {
        await carry();
        const told = await talk('leatherworker', [
            'What do you do here?',
            'Snakeskin.',
            'What do you do here?',
            "I'm bored of leather already.",
        ]);
        expect(told).toContain('It only costs 15 pieces of gold.');
        expect(told).toContain('Is there anything else I can help you with?');
        expect(told).toContain('an arrow in the backside will soon fix that!');
        await carry({ 'rs:cowhide': 1 });
        await talk('leatherworker', ["I'd like you to tan something for me."]);
        await screenTexts();
    });
});
