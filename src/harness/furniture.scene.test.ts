import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import { actionHookMap } from '@engine/plugins/loader';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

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
    });

    afterAll(async () => {
        actionHookMap.object_interaction = actionHookMap.object_interaction!.filter(hook => !('at' in hook));
        await scene.destroy();
    });

    it('finds nothing to read in a bookcase', () => {
        const chat = results.bookcase as string[];
        expect(chat[0]).toBe('You search the bookcase...');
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
        expect(results.chestSearch).toEqual(['You find nothing.']);
        expect(results.chestShut).toContain(375);
        expect(results.chestShut).not.toContain(378);
    });

    it('opens the spooky wardrobe, empty or with its skeleton, and closes it', () => {
        expect(results.wardrobeOpen).toEqual([]);
        const opened = results.wardrobeOpenedAs as number[];
        expect(opened.includes(389) || opened.includes(390)).toBe(true);
        expect(['The wardrobe is empty.', "Eek! There's a skeleton in there."]).toContain((results.wardrobeSearch as string[])[0]);
        expect(results.wardrobeAfterClose).toContain(388);
    });
});
