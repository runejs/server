import { findItem, itemMap } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** More of members' items through the client: what is read or preached from, and two that empty or break. */
describe("members' books and scrolls", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: string[] = [];
    let spoken: { tick: number; line: string }[] = [];
    let animations: jest.SpyInstance;
    const spies: jest.SpyInstance[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const carry = async (...keys: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await time.advance(2);
        said = [];
        spoken = [];
        animations.mockClear();
    };
    const shown = async () =>
        ((await player.interfaces()).widgets.screen ?? [])
            .filter(({ visible, text }) => visible && text)
            .sort((a, b) => a.y - b.y)
            .map(({ text }) => text)
            .join(' ');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 104 });
        scene.placePlayer({ at: { x: 3222, y: 3222 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        const { outgoingPackets } = self();
        const { chatboxMessage } = outgoingPackets;
        const { forceChat } = self();
        animations = jest.spyOn(self(), 'playAnimation');
        spies.push(
            animations,
            jest.spyOn(outgoingPackets, 'chatboxMessage').mockImplementation(line => {
                said.push(line);
                chatboxMessage.call(outgoingPackets, line);
            }),
            jest.spyOn(self(), 'forceChat').mockImplementation(line => {
                spoken.push({ tick: scene.world.currentTick, line });
                forceChat.call(self(), line);
            }),
        );
    }, 180_000);

    afterAll(async () => {
        spies.forEach(spy => spy.mockRestore());
        await scene.destroy();
    });

    it.each([
        ['rs:holy_book', 1335, 'Wedding Ceremony', 'I now join you in the eyes of Saradomin.'],
        ['rs:unholy_book', 1336, 'Last Rites', 'This is the creed of Zamorak.'],
        ['rs:book_of_balance', 1337, 'Preach', 'May Guthix bring you balance.'],
    ])('preaches from %s, three lines four ticks apart', async (book, animation, rite, last) => {
        await carry(book);
        await player.click('item:0', 'Preach');
        const asked = await talkThrough(player, time, [rite]);
        expect(asked).toContain('Blessings');
        await time.advance(14);
        expect(animations.mock.calls.map(([played]) => played)).toEqual([animation]);
        expect(spoken).toHaveLength(3);
        expect(spoken[2].line).toBe(last);
        expect(spoken.map(({ tick }) => tick - spoken[0].tick)).toEqual([0, 4, 8]);
    });

    it('reads every scroll a champion sends, and both gnome recipe books', async () => {
        // All but the human champion's, 6808, which nothing drops and whose words are not known
        const scrolls = Object.keys(itemMap).filter(
            key => findItem(key)?.name.toLowerCase() === 'champion scroll' && key !== 'rs:champion_scroll:6808' && !key.includes('noted'),
        );
        const read: string[] = [];
        for (const scroll of scrolls) {
            await carry(scroll);
            await player.click('item:0', 'Read');
            await time.advance(2);
            read.push(await shown());
        }
        expect(read.filter(text => !/Champions.*Champion of /.test(text))).toEqual([]);
        expect(new Set(read).size).toBe(10);
        for (const [book, first] of [
            ['rs:cocktail_guide', 'Blurberry Special'],
            ['rs:gianne_s_cook_book', 'Chocolate Bomb'],
        ]) {
            await carry(book);
            await player.click('item:0', 'Read');
            await time.advance(2);
            expect(await shown()).toContain(first);
        }
    });

    it('empties a fishbowl, weed and all, and turns bones to bananas with a tablet', async () => {
        for (const bowl of ['rs:fishbowl:6668', 'rs:fishbowl:6669']) {
            await carry(bowl);
            await player.click('item:0', 'Empty');
            await time.advance(1);
            expect(held()).toEqual([gameId('rs:fishbowl')]);
        }
        await carry('rs:bones_to_bananas');
        await player.click('item:0', 'Break');
        await time.advance(2);
        expect([held(), said]).toEqual([[gameId('rs:bones_to_bananas')], ["You aren't holding any bones!"]]);
        // A pile of tablets loses one
        await carry('rs:bones_to_bananas', 'rs:bones_to_bananas', 'rs:bones', 'rs:logs', 'rs:bones');
        await player.click('item:0', 'Break');
        await time.advance(2);
        expect(held()).toEqual(['rs:bones_to_bananas', 'rs:banana', 'rs:logs', 'rs:banana'].map(gameId));
        expect(self().inventory.amount(gameId('rs:bones_to_bananas'))).toBe(1);
        expect(animations.mock.calls.map(([played]) => played)).toEqual([4069]);
    });
});
