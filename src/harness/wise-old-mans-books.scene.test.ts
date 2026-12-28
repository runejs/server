import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { meetsHim } from '@plugins/npcs/draynor/wise-old-man/acquaintance';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * The bookshelves in the Wise Old Man's house: each says what OSRS's recordings have it say (cap3202, cap1768); searching
 * turns up his three books, one of each; and they are read in the cache's book, on as many pages as the wiki's pictures
 * show (two double pages for "Perception and Reality", one for "Graphical solution of mathematical problems").
 */
describe("the Wise Old Man's bookshelves", () => {
    const BOOK_INTERFACE = 26;
    const PREVIOUS_PAGE = `widget:${(BOOK_INTERFACE << 16) | 64}`;
    const NEXT_PAGE = `widget:${(BOOK_INTERFACE << 16) | 66}`;
    const BOOKS = ['rs:strange_book', 'rs:book_of_folklore', 'rs:book_on_chickens'];
    const REMARKS = [
        `Ok, that's weird!`,
        `Is it really safe to keep these here?`,
        `Why does he want all these tinderboxes?`,
        `What the heck could he be planning with all these tinderboxes?`,
    ];
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let oldMan: Npc;

    const id = (key: string) => findItem(key)!.gameId;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.items.filter(item => item?.itemId === id(key)).length;

    const search = async (shelf: { id: number; x: number; y: number }, from: { x: number; y: number }): Promise<string> => {
        self().teleport(new Position(from.x, from.y, 0));
        await time.advance(3);
        await player.click(`object:${shelf.id}@${shelf.x},${shelf.y}`, 'Search');
        return talkThrough(player, time);
    };
    const read = async (key: string, section?: string): Promise<string[]> => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(id(key))}`, 'Read');
        if (section) {
            await talkThrough(player, time, [section], 12);
        }
        await time.advance(2);
        const spreads: string[] = [];
        for (let turns = 0; turns < 5; turns++) {
            const shown = ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.text);
            const text = shown.map(widget => widget.text).join(' ');
            if (spreads.at(-1) === text) {
                break;
            }
            spreads.push(text);
            const turned = await player.click(NEXT_PAGE).then(
                () => true,
                () => false,
            );
            if (!turned) {
                break;
            }
            await time.advance(2);
        }
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        return spreads;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 5507 });
        scene.placePlayer({ at: { x: 3088, y: 3253 } });
        // He comes with the world's imported NPCs, which a scene leaves out
        oldMan = await scene.spawnNpc('rs:wise_old_man', { x: 3090, y: 3252 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stay shut to a stranger', async () => {
        const said = await search({ id: 7066, x: 3087, y: 3253 }, { x: 3088, y: 3253 });
        expect(said).toContain("It'd be politer to come and talk to me before you start messing around with my possessions!");
        expect(BOOKS.map(held)).toEqual([0, 0, 0]);
        meetsHim(self());
    }, 120_000);

    it('say what stands on them', async () => {
        expect(await search({ id: 7065, x: 3087, y: 3254 }, { x: 3088, y: 3254 })).toContain(
            'The bookshelf contains lots of antiquarian books.',
        );
        expect(await search({ id: 7066, x: 3087, y: 3253 }, { x: 3088, y: 3253 })).toMatch(/antiquarian books, +and a little toy horsie\./);
    }, 120_000);

    it('have tinderboxes, and one for a player without, who wonders at them', async () => {
        expect(held('rs:tinderbox')).toBe(0);
        const said = await search({ id: 7073, x: 3094, y: 3253 }, { x: 3093, y: 3253 });
        expect(said).toMatch(/antiquarian books, +and also a few tinderboxes\./);
        expect(REMARKS.some(remark => said.includes(remark))).toBe(true);
        await search({ id: 7073, x: 3094, y: 3253 }, { x: 3093, y: 3253 });
        expect(held('rs:tinderbox')).toBe(1);
    }, 120_000);

    it('turn up his three books, and never a second copy', async () => {
        for (let searches = 0; searches < 12 && BOOKS.some(key => !held(key)); searches++) {
            await search({ id: 7066, x: 3087, y: 3253 }, { x: 3088, y: 3253 });
        }
        await search({ id: 7066, x: 3087, y: 3253 }, { x: 3088, y: 3253 });
        expect(BOOKS.map(held)).toEqual([1, 1, 1]);
    }, 240_000);

    it('are read page by page, as long as in the wiki’s pictures', async () => {
        const perception = await read('rs:strange_book', 'Perception and Reality');
        expect(perception).toHaveLength(2);
        expect(perception[0]).toContain('Perception and Reality');
        expect(perception[1]).toContain('natural philosophy.');
        const graphical = await read('rs:strange_book', 'Graphical solution of mathematical problems');
        expect(graphical).toHaveLength(1);
        expect(graphical[0]).toContain('try it for themselves!');
        expect((await read('rs:book_of_folklore'))[0]).toContain('The Myth of the Elder-dragons');
        expect((await read('rs:book_on_chickens'))[0]).toContain('The Origins of the Bird of Evil');
    }, 240_000);

    it('turn forward, back and forward again', async () => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(id('rs:book_on_chickens'))}`, 'Read');
        await time.advance(2);
        const shown = async () =>
            ((await player.interfaces()).widgets.screen ?? []).some(
                widget => widget.visible && widget.text?.includes('Many are the rumours'),
            );
        const atFirstPage = [await shown()];
        for (const arrow of [NEXT_PAGE, PREVIOUS_PAGE, NEXT_PAGE]) {
            await player.click(arrow);
            await time.advance(2);
            atFirstPage.push(await shown());
        }
        expect(atFirstPage).toEqual([true, false, true, false]);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('are given back to him, all of them for the one shown', async () => {
        self().teleport(new Position(3089, 3252, 0));
        await time.advance(3);
        await player.openTab(INVENTORY_TAB);
        await player.click(`item:${self().inventory.findIndex(id('rs:strange_book'))}`, 'Use');
        await time.advance(1);
        const target = `npc:${oldMan.worldIndex}`;
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
        expect(await talkThrough(player, time)).toMatch(/That's mine\. I'll take it back, +thank you very much!/);
        expect(BOOKS.map(held)).toEqual([0, 0, 0]);
    }, 120_000);
});
