import { gameId } from '@engine/config/item-keys';
import { wrapText } from '@engine/util/strings';
import { BOOK_INTERFACE, NEXT_PAGE, PREVIOUS_PAGE, layOut } from '@plugins/items/books/book-reader';
import * as books from '../../data/config/books.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/** The options of items that lie about, or are sold, without their quests: books, papers, lights, drinks and a few others. */
describe('items in the hand', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const texts = async (): Promise<string> =>
        Object.values((await player.interfaces()).widgets)
            .flat()
            .map(widget => (widget as { text?: string }).text ?? '')
            .join(' ')
            .replace(/<[^<>]*>/g, '')
            .replace(/\s+/g, ' ');
    const chat = async (lines: number) => (await player.look(1)).chat.slice(-lines).map(line => line.text);

    /** Gives the player this alone, and clicks its option. */
    const use = async (key: string, option: string, ticks = 2) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().giveItem(key);
        await time.advance(1);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', option);
        await time.advance(ticks);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 45 });
        scene.placePlayer({ at: { x: 3222, y: 3222 }, skills: { hitpoints: 50, attack: 50, strength: 50, mining: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(Object.keys(books).filter(key => key.startsWith('rs:') && key !== 'rs:moonclan_manual'))('opens %s', async key => {
        await use(key, 'Read', key === 'rs:old_journal' ? 9 : 2);
        const { title } = books[key as keyof typeof books];
        expect(await texts()).toContain(title);
        // To its last page and back
        const pages = layOut(books[key as keyof typeof books].pages, line => wrapText(line, 202, 497));
        const last = Math.ceil(pages.length / 2) - 1;
        for (const arrow of [...Array(last).fill(NEXT_PAGE), ...Array(last).fill(PREVIOUS_PAGE)]) {
            await player.click(`widget:${(BOOK_INTERFACE << 16) | arrow}`);
            await time.advance(2);
        }
        expect(await texts()).toContain(title);
    });

    it('opens the Moonclan manual after a remark on its missing words', async () => {
        await use('rs:moonclan_manual', 'Read');
        expect(await texts()).toContain('seems some of the words are missing');
        await new Conversation(player, time).click('Click here to continue');
        await time.advance(2);
        expect(await texts()).toContain('A Primer in the Mystical Arts');
    });

    it('shows a letter on the scroll, and asks before the scrolls of Ah Za Rhoon', async () => {
        await use('rs:letter:4615', 'Read');
        expect(await texts()).toContain('Dearest Varmen,');
        await use('rs:tattered_scroll', 'Read');
        expect(await texts()).toContain('part of a scroll about someone called Bervirius');
    });

    it.each([
        ['rs:stone_plaque', 'Read', 'The markings are very intricate.'],
        ['rs:stone_tablet', 'Read', 'Tremble mortal'],
        ['rs:panning_tray', 'Search', 'why am I searching an empty tray?'],
        ['rs:druid_pouch', 'Fill', "You've not been told how to use this item yet."],
    ])('answers %s in a box', async (key, option, words) => {
        await use(key, option);
        expect(await texts()).toContain(words);
    });

    it.each([
        ['rs:shaman_robe', 'Search', ['You search the robe.', 'You find nothing.']],
        ['rs:pigeon_cage', 'Open', ['You open the cage', "The pigeons don't want to leave"]],
        ['rs:silver_sickle_b', 'Cast Bloom', ['You need to be blessed before you can cast this spell.']],
    ])('answers %s in the chat', async (key, option, lines) => {
        await use(key, option);
        expect(await chat(lines.length)).toEqual(lines);
    });

    it.each([
        ['rs:lit_candle', 'rs:candle'],
        ['rs:lit_black_candle', 'rs:black_candle'],
        ['rs:lit_torch', 'rs:unlit_torch'],
    ])('puts out %s, and a tinderbox lights it again', async (lit, unlit) => {
        await use(lit, 'Extinguish');
        expect(held()).toEqual([gameId(unlit)]);
        self().giveItem('rs:tinderbox');
        await time.advance(1);
        await player.click('item:1', 'Use');
        await time.advance(1);
        await player.click('item:0', (await player.menuFor('item:0')).menu.find(each => each.option.startsWith('Use'))!.option);
        await time.advance(2);
        expect(held()).toEqual([gameId(lit), gameId('rs:tinderbox')]);
    });

    it("drinks a bottle of wine, a cup of tea and Braindeath 'rum'", async () => {
        const { hitpoints, attack, strength, defence } = self().skills;
        // Once a minute a point comes back by itself, or a raised level sinks by one: that may be between the sip and the look
        const healed = (by: number) => [by, by + 1].includes(hitpoints.level - 20);
        const drainedTo = (to: number, { level }: { level: number }) => [to, to + 1].includes(level);
        const raisedTo = (to: number, { level }: { level: number }) => [to, to - 1].includes(level);
        self().skills.setLevel('hitpoints', 20);
        await use('rs:bottle_of_wine', 'Drink');
        expect([held(), healed(14), drainedTo(47, attack)]).toEqual([[gameId('rs:empty_wine_bottle')], true, true]);
        await time.advance(3);
        self().skills.setLevel('hitpoints', 20);
        await use('rs:cup_of_tea', 'Drink');
        expect([held(), healed(3)]).toEqual([[gameId('rs:empty_cup')], true]);
        await time.advance(3);
        self().skills.setLevel('defence', 40);
        await use('rs:braindeath_rum', 'Drink');
        expect([held(), raisedTo(53, strength), drainedTo(36, defence)]).toEqual([[], true, true]);
        expect(await chat(1)).toEqual(["With a sense of impending doom you drink the 'rum'. You try very hard not to die."]);
    });

    it("empties a vial of Relicym's balm", async () => {
        await use('rs:relicym_s_balm_3', 'Empty');
        expect(held()).toEqual([gameId('rs:vial')]);
    });
});
