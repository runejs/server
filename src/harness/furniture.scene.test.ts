import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { actionHookMap } from '@engine/plugins/loader';
import { Position } from '@engine/world/position';
import { somethingInside } from '../../data/config/furniture.json';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { searchesFind } from './util/something-inside';

// What a search turns up is left to the dice in one test alone, which asks for it
beforeAll(() => searchesFind('nothing'));
afterAll(() => searchesFind('as in the game'));

/**
 * Camelot's furniture answers with the game's lines: bookcases, crates and sacks hold nothing, a chest and the
 * spooky wardrobe open, can be searched and shut, and a hook pinned to one bookcase's tile replaces the generic one
 * there.
 */
describe('furniture', () => {
    const PINNED_BOOKCASE = { x: 2763, y: 3517, level: 1 };
    const CLUE = 'Tucked between two books is a folded note.';
    const BOOKCASE_LINES = [
        'None of them look very interesting.',
        'You find nothing to interest you.',
        "You don't find anything that you'd ever want to read.",
        "It's full of books, but none of them look very interesting.",
    ];

    // An open tile in the first-floor hall, clear on every side
    const OPEN_SACKS = { x: 2754, y: 3515, level: 1 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const chatOf = (observations: Observation[]) =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String((o as { message?: unknown }).message));

    const standAt = async (x: number, y: number, level: number) => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(x, y, level));
        await time.advance(4);
    };

    const objectAt = async (x: number, y: number) =>
        (await player.look(8)).entities.filter(e => e.type === 'object' && e.at.x === x && e.at.y === y);

    /** Clicks the object with that id on that tile and returns the chat of the next few ticks. */
    const use = async (id: number, x: number, y: number, option: string): Promise<string[]> => {
        const target = (await objectAt(x, y)).find(e => e.id === id);
        if (!target) {
            throw new Error(`No object ${id} at ${x},${y}.`);
        }
        await player.click(target.ref, option);
        return chatOf((await time.advance(5)).observations);
    };

    /** How many ticks after the hand goes to it the client sees it as `becomes`. */
    const movesAfter = async (id: number, x: number, y: number, option: string, becomes: number[]): Promise<number | null> => {
        const hand = jest.spyOn(scene.world.findPlayer(scene.username)!, 'playAnimation');
        const target = (await objectAt(x, y)).find(e => e.id === id)!;
        await player.click(target.ref, option);
        let gesture: number | null = null;
        let moved: number | null = null;
        for (let tick = 0; tick < 8 && moved === null; tick++) {
            await time.advance(1);
            gesture ??= hand.mock.calls.length > 0 ? tick : null;
            moved = (await objectAt(x, y)).some(e => becomes.includes(e.id!)) ? tick : null;
        }
        hand.mockRestore();
        return gesture === null || moved === null ? null : moved - gesture;
    };

    const results: Record<string, unknown> = {};

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12 });
        const pinned: ObjectInteractionActionHook = {
            type: 'object_interaction',
            objectIds: 380,
            options: 'search',
            walkTo: true,
            at: PINNED_BOOKCASE,
            handler: ({ player: searcher }) => searcher.sendMessage(CLUE),
        };
        actionHookMap.object_interaction!.push(pinned);

        // Camelot's own sacks are walled in, so a sack is set down in the open on the same floor to search
        scene.spawnObject({ id: 365, at: OPEN_SACKS, orientation: 0 });
        scene.placePlayer({ at: { x: 2759, y: 3516, level: 1 } });
        ({ player, time } = await scene.begin());

        results.bookcase = await use(380, 2759, 3517, 'Search');
        await standAt(2763, 3516, 1);
        results.pinnedBookcase = await use(380, PINNED_BOOKCASE.x, PINNED_BOOKCASE.y, 'Search');
        await standAt(2767, 3497, 1);
        results.walledInSacks = await use(365, 2768, 3496, 'Search');
        await standAt(OPEN_SACKS.x, OPEN_SACKS.y - 2, 1);
        results.sacks = await use(365, OPEN_SACKS.x, OPEN_SACKS.y, 'Search');

        await standAt(2765, 3497, 1);
        results.wardrobeOpen = await use(388, 2765, 3496, 'Open');
        const opened = (await objectAt(2765, 3496)).map(e => e.id);
        results.wardrobeOpenedAs = opened;
        const openId = opened.includes(390) ? 390 : 389;
        results.wardrobeSearch = await use(openId, 2765, 3496, 'Search');
        await use(openId, 2765, 3496, 'Close');
        results.wardrobeAfterClose = (await objectAt(2765, 3496)).map(e => e.id);

        await standAt(2762, 3503, 2);
        results.crate = await use(357, 2763, 3502, 'Search');
        results.inventoryAfterCrate = (await player.look(0)).inventory.length;

        await standAt(2748, 3494, 2);
        await use(375, 2748, 3495, 'Open');
        results.chestOpened = (await objectAt(2748, 3495)).map(e => e.id);
        results.chestSearch = await use(378, 2748, 3495, 'Search');
        await use(378, 2748, 3495, 'Shut');
        results.chestShut = (await objectAt(2748, 3495)).map(e => e.id);
        const chestMoves = [await movesAfter(375, 2748, 3495, 'Open', [378]), await movesAfter(378, 2748, 3495, 'Shut', [375])];
        await standAt(2765, 3497, 1);
        const wardrobeMoves = await movesAfter(388, 2765, 3496, 'Open', [389, 390]);
        results.moves = [...chestMoves, wardrobeMoves];
    });

    afterAll(async () => {
        actionHookMap.object_interaction = actionHookMap.object_interaction!.filter(hook => !('at' in hook));
        await scene.destroy();
    });

    it('finds nothing to read in a bookcase', () => {
        const chat = results.bookcase as string[];
        expect(chat[0]).toBe('You search the books...');
        expect(BOOKCASE_LINES).toContain(chat[1]);
    });

    it('lets a hook pinned to one bookcase replace the generic search there', () => {
        expect(results.pinnedBookcase).toEqual([CLUE]);
    });

    it('finds nothing in the sacks', () => {
        expect(results.sacks).toEqual(["There's nothing interesting in these sacks."]);
    });

    it("cannot reach Camelot's sacks, walled in on three sides and a broom on the fourth", () => {
        // Only a corner touches them, and an object is not used across a corner
        expect(results.walledInSacks).toEqual(["I can't reach that!"]);
    });

    it('finds nothing in a crate, vegetables included', () => {
        expect(results.crate).toEqual(['You search the crate but find nothing.']);
        expect(results.inventoryAfterCrate).toBe(0);
    });

    it('opens, searches and shuts a chest', () => {
        expect(results.chestOpened).toContain(378);
        expect(results.chestSearch).toEqual(['You search the chest but find nothing.']);
        expect(results.chestShut).toContain(375);
        expect(results.chestShut).not.toContain(378);
    });

    it('moves lids and doors a tick after the hand goes to them, as recorded', () => {
        expect(results.moves).toEqual([1, 1, 1]);
    });

    it('opens the spooky wardrobe, empty or with its skeleton, and closes it', () => {
        expect(results.wardrobeOpen).toEqual([]);
        const opened = results.wardrobeOpenedAs as number[];
        expect(opened.includes(389) || opened.includes(390)).toBe(true);
        expect(['The wardrobe is empty.', "Eek! There's a skeleton in there."]).toContain((results.wardrobeSearch as string[])[0]);
        expect(results.wardrobeAfterClose).toContain(388);
    });
});

/**
 * Furniture outside Camelot, in ids the old hand-typed lists had not: Draynor Village's crates and wardrobes, the
 * haystack by its wheat field, and Edgeville's coffins. The lines, the animations and the sounds of the first three
 * are recorded in OSRS (cap3202, cap1718) on these same objects.
 */
describe('furniture about F2P towns', () => {
    const BEND = 827;
    const SOUND = { wardrobeOpen: 96, wardrobeClose: 95, coffinOpen: 54, cupboardOpen: 58, cupboardClose: 57 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let crate: Observation[];
    let hay: { observations: Observation[]; ticks: number } | undefined;
    let needles: number;
    let wardrobe: { opened: Observation[]; searched: Observation[]; closed: Observation[] };
    let coffin: Observation[];
    const cupboards: { sounds: number[]; said: string[]; back: boolean }[] = [];

    const chat = (observations: Observation[]) =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String((o as { message?: unknown }).message));
    const sounds = (observations: Observation[]) => observations.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
    const standAt = async (x: number, y: number) => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const click = async (ids: number[], option: string, ticks: number): Promise<Observation[]> => {
        const { self, entities } = await player.look(6);
        const away = (at: { x: number; y: number }) => Math.abs(at.x - self.position.x) + Math.abs(at.y - self.position.y);
        const [nearest] = entities.filter(e => e.type === 'object' && ids.includes(e.id!)).sort((a, b) => away(a.at) - away(b.at));
        await player.click(nearest.ref, option);
        return (await time.advance(ticks)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 300 });
        // Where the recorded player stood, outside Aggie's house
        scene.placePlayer({ at: { x: 3090, y: 3257 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        crate = await click([16564, 16565], 'Search', 5);

        await standAt(3085, 3257);
        const opened = await click([5622], 'Open', 6);
        const searched = await click([5623, 5624], 'Search', 5);
        wardrobe = { opened, searched, closed: await click([5623, 5624], 'Close', 6) };

        await standAt(3150, 3303);
        // One search in ten finds a needle, and one in fifty pricks (haystack.test.ts): this is about one that finds nothing
        for (let search = 0; search < 6 && !(hay && chat(hay.observations).includes('You find nothing of interest.')); search++) {
            const self = scene.world.findPlayer(scene.username)!;
            self.interfaceState.closeAllSlots();
            self.inventory.clear();
            await time.advance(1);
            const target = (await player.look(4)).entities.find(e => e.type === 'object' && e.id === 300);
            await player.click(target!.ref, 'Search');
            const observations: Observation[] = [];
            let ticks = -1;
            for (let tick = 0; tick < 10; tick++) {
                const seen = (await time.advance(1)).observations;
                observations.push(...seen);
                if (ticks >= 0) {
                    ticks++;
                } else if (chat(seen).includes('You search the haystack...')) {
                    ticks = 0;
                }
                if (chat(seen).includes('You find nothing of interest.')) {
                    break;
                }
            }
            hay = { observations, ticks };
        }
        needles = scene.world.findPlayer(scene.username)!.inventory.items.filter(Boolean).length;

        await standAt(3095, 3476);
        coffin = await click([398], 'Open', 5);

        // A cupboard in Brimhaven, and the Sorcerer's Tower's, which has a line of its own
        for (const { at, from, closed, open, close } of [
            { at: { x: 2766, y: 3196 }, from: { x: 2766, y: 3197 }, closed: 367, open: 370, close: 'Shut' },
            { at: { x: 2698, y: 3404 }, from: { x: 2699, y: 3404 }, closed: 369, open: 372, close: 'Close' },
        ]) {
            await standAt(from.x, from.y);
            const opened = await click([closed], 'Open', 6);
            const searched = await click([open], 'Search', 5);
            const shut = await click([open], close, 6);
            const back = (await player.look(4)).entities.some(
                e => e.type === 'object' && e.id === closed && e.at.x === at.x && e.at.y === at.y,
            );
            cupboards.push({ sounds: [...sounds(opened), ...sounds(shut)], said: chat(searched), back });
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("finds nothing in Draynor's crates", () => {
        expect(chat(crate)).toEqual(['You search the crate but find nothing.']);
    });

    it('finds some small thing in a crate, when it does, and puts it in the pack', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        self.inventory.clear();
        await standAt(3090, 3257);
        searchesFind('something');
        try {
            expect(chat(await click([16564, 16565], 'Search', 4))).toEqual(['You search the crate...']);
        } finally {
            searchesFind('nothing');
        }
        const [box] = await new Conversation(player, time).until("You've found", 5);
        const found = self.inventory.items.filter(Boolean);
        expect(found).toHaveLength(1);
        const { called } = somethingInside.things.find(({ item }) => gameId(item) === found[0]!.itemId)!;
        expect(box).toBe(`You've found ${called}!`);
    });

    it("finds nothing in a quest's own chest that stands open, and cannot shut it", async () => {
        const self = scene.world.findPlayer(scene.username)!;
        const [CLOSED, OPEN] = [2826, 378];
        const at = new Position(2526, 3032, 0);
        await standAt(at.x + 1, at.y);
        const { object } = scene.world.findObjectAtLocation(self, CLOSED, at);
        void self.instance.replaceGameObject(OPEN, object!, 100);
        await time.advance(1);
        searchesFind('something');
        try {
            expect(chat(await click([OPEN], 'Search', 4))).toEqual(['Nothing interesting happens.']);
            expect(chat(await click([OPEN], 'Shut', 4))).toEqual(['Nothing interesting happens.']);
        } finally {
            searchesFind('nothing');
        }
        expect(
            (await player.look(3)).entities.filter(e => e.type === 'object' && e.at.x === at.x && e.at.y === at.y).map(e => e.id),
        ).toEqual([OPEN]);
    });

    it('shuts a chest that stands in for another as an ordinary one, and the map has its own back in time (OSRS 3231, t4986 to t5548)', async () => {
        const [ROCK_CHEST, OPEN, SHUT, STANDS] = [2380, 378, 375, 299];
        const at = new Position(3367, 3338, 0);
        const self = scene.world.findPlayer(scene.username)!;
        self.inventory.clear();
        await standAt(at.x - 1, at.y);
        /** What stands there: for the server, and in the client. */
        const there = async () => [
            [ROCK_CHEST, OPEN, SHUT].filter(id => scene.world.findObjectAtLocation(self, id, at).object),
            (await player.look(3)).entities.filter(e => e.type === 'object' && e.at.x === at.x && e.at.y === at.y).map(e => e.id),
        ];
        const both = (id: number) => [[id], [id]];
        await click([ROCK_CHEST], 'Open', 4);
        expect(await there()).toEqual(both(OPEN));
        await click([OPEN], 'Shut', 4);
        expect(await there()).toEqual(both(SHUT));
        await click([SHUT], 'Open', 4);
        expect(await there()).toEqual(both(OPEN));
        // The rock came of the first opening alone
        expect(self.inventory.items.filter(Boolean)).toHaveLength(1);
        await click([OPEN], 'Shut', 4);
        await time.advance(STANDS - 5);
        expect(await there()).toEqual(both(SHUT));
        await time.advance(5);
        expect(await there()).toEqual(both(ROCK_CHEST));
    });

    it("opens, searches and closes Draynor's wardrobe, with its sounds", () => {
        expect(sounds(wardrobe.opened)).toContain(SOUND.wardrobeOpen);
        expect(['The wardrobe is empty.', "Eek! There's a skeleton in there."]).toContain(chat(wardrobe.searched)[0]);
        expect(sounds(wardrobe.closed)).toContain(SOUND.wardrobeClose);
    });

    it('bends into the haystack and finds nothing of interest three ticks later', () => {
        expect(hay!.observations.some(o => o.type === 'self.animation' && o.id === BEND)).toBe(true);
        expect(chat(hay!.observations)).toEqual(['You search the haystack...', 'You find nothing of interest.']);
        expect([hay!.ticks, needles]).toEqual([3, 0]);
    });

    it("creaks Edgeville's coffin open", () => {
        expect(chat(coffin)).toEqual(['The coffin creaks open...']);
        expect(sounds(coffin)).toContain(SOUND.coffinOpen);
    });

    it('opens, searches and shuts cupboards, three of which say it their own way', () => {
        expect(cupboards.map(({ said }) => said)).toEqual([['The cupboard is empty.'], ['You search the cupboard but find nothing.']]);
        for (const cupboard of cupboards) {
            expect(cupboard.sounds).toEqual([SOUND.cupboardOpen, SOUND.cupboardClose]);
            expect(cupboard.back).toBe(true);
        }
    });
});
