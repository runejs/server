import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** The bookcases of a house through the client: what they list, page by page, a book taken, read and put back, and what they have no space for. */
describe("a house's bookcases", () => {
    const PARLOUR = { x: 0, y: 1 };
    const STUDY = { x: 0, y: 2 };
    const WOODEN = 13597;
    const MAHOGANY = 13599;
    const READER = 26;
    const NO_SPACE = "There doesn't seem to be space for that on the bookcase.";
    const TAKEN = 'You take the book.';
    /** What this player has been given in the game, or has done the quest of: seven books with the house's own two. */
    const CARRIED = ['rs:security_book', 'rs:crumbling_tome', 'rs:abyssal_book'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const shut = async (): Promise<void> => {
        home.self.interfaceState.closeAllSlots();
        await time.advance(1);
    };
    /** The lines the chatbox offers, top to bottom, once the page that ends so is up. */
    const page = async (last: string): Promise<string[]> => {
        await home.until(async () => (await home.box()).endsWith(last));
        const { widgets } = await player.interfaces();
        const lines = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].filter(({ visible, text }) => visible && text);
        return lines.map(({ text }) => text!).slice(-5);
    };
    const times = async (line: string): Promise<number> => (await home.chat()).filter(text => text === line).length;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1897 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 60 },
            quests: { 'rs:shield_of_arrav': 'complete', 'rs:waterfall_quest': 'complete' },
            inventory: [...CARRIED, 'rs:book_on_chickens'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle([
            { kind: 'parlour', ...PARLOUR, turn: 0, pieces: { bookcase: 'wooden_bookcase' } },
            { kind: 'study', ...STUDY, turn: 0, pieces: { bookcase: 'mahogany_bookcase' } },
        ]);
        await home.standIn(PARLOUR, { x: 4, y: 4 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('list what the player has had and what their quests have left, four to a page', async () => {
        await home.use(WOODEN, 'Search');
        expect(await page('More')).toEqual([
            'Guide to Construction',
            "Party Pete's Bumper Book of Games",
            'RuneScape Account Security',
            'Abyssal Research Notes',
            'More',
        ]);
        await home.choose('More');
        expect((await page('Finish')).slice(-4)).toEqual([
            'The Shield of Arrav',
            'Book on Baxtorian (The Missing Relics)',
            'Legend of the Brothers',
            'Finish',
        ]);
    }, 120_000);

    it('give nothing to whoever finishes', async () => {
        const before = home.self.inventory.items.filter(Boolean).length;
        await home.choose('Finish');
        await time.advance(2);
        expect((await home.box()).includes('Finish')).toBe(false);
        expect(home.self.inventory.items.filter(Boolean).length).toBe(before);
        expect(await times(TAKEN)).toBe(0);
    }, 120_000);

    it('give a book, which can be read', async () => {
        const played = jest.spyOn(home.self, 'playAnimation');
        await home.use(WOODEN, 'Search');
        await home.choose("Party Pete's Bumper Book of Games");
        await home.says(TAKEN);
        expect(played.mock.calls).toContainEqual([3659]);
        played.mockRestore();
        expect(home.held('rs:game_book')).toBe(1);
        await player.click(`item:${home.self.inventory.findIndex('rs:game_book')}`, 'Read');
        await home.until(async () => (await home.screen()) === READER);
        const { widgets } = await player.interfaces();
        const texts = (widgets.screen ?? []).flatMap(({ visible, text }) => (visible && text ? [text] : []));
        expect(texts).toEqual(expect.arrayContaining(["Party Pete's Bumper Book of Games", 'HANGMAN', 'take turns to guess one']));
        await shut();
    }, 120_000);

    it('give no second copy of one', async () => {
        await home.use(WOODEN, 'Search');
        await home.choose("Party Pete's Bumper Book of Games");
        await time.advance(3);
        expect(home.held('rs:game_book')).toBe(1);
        expect(await times(TAKEN)).toBe(1);
    }, 120_000);

    it('take a book of theirs back, in any room, and have it still', async () => {
        await home.standIn(STUDY, { x: 4, y: 4 });
        await home.useOn('rs:crumbling_tome', MAHOGANY, 8);
        expect(home.held('rs:crumbling_tome')).toBe(0);
        await home.use(MAHOGANY, 'Search');
        await home.choose('More');
        await home.choose('Legend of the Brothers');
        await home.until(() => home.held('rs:crumbling_tome') === 1);
        expect(await times(NO_SPACE)).toBe(0);
    }, 120_000);

    it('have no space for what does not belong on them', async () => {
        await home.useOn('rs:book_on_chickens', MAHOGANY, 8);
        await home.says(NO_SPACE);
        expect(home.held('rs:book_on_chickens')).toBe(1);
    }, 120_000);

    it('give none into a full pack', async () => {
        while (home.self.giveItem('rs:rope')) {
            // Until it is full
        }
        await time.advance(1);
        await home.use(MAHOGANY, 'Search');
        await home.choose('Guide to Construction');
        await time.advance(3);
        expect(home.held('rs:construction_guide')).toBe(0);
    }, 120_000);
});
