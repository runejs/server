import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import {
    RING_NEST_CONTENTS,
    SEARCHABLE_NESTS,
    SEED_NEST_CONTENTS,
    SEED_TAKEN,
    WYSONS_NEST_CONTENTS,
} from '@plugins/skills/woodcutting/birds-nest.constants';
import { dropNest } from '@plugins/skills/woodcutting/woodcutting.plugin';
import type { Observation, Until } from './clock';
import { PlayerChannel } from './player';
import { Scene } from './scene';
import { Conversation } from './util/conversation';

/**
 * Searching bird's nests through the client: the nest is right-clicked in the inventory, "Search" is chosen, and
 * what was inside appears while the nest is left empty in its slot. Also checks that the nest, egg, seed and ring
 * definitions the plugin names in data/config resolve to the cache items they claim to be.
 */
describe("bird's nests", () => {
    const SEED = 1337;
    const AT = { x: 3222, y: 3218 };
    const gameId = (tag: string): number => findItem(tag)!.gameId;
    const ofType = (observations: Observation[], type: string): Observation[] => observations.filter(o => o.type === type);
    const messages = (observations: Observation[]): string[] =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

    describe('the definitions the plugin relies on', () => {
        let scene: Scene;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('name the five nests and the empty one by their cache ids', () => {
            expect(
                [
                    'rs:birds_nest_red_egg',
                    'rs:birds_nest_green_egg',
                    'rs:birds_nest_blue_egg',
                    'rs:birds_nest_seeds',
                    'rs:birds_nest_ring',
                    'rs:birds_nest_empty',
                ].map(gameId),
            ).toEqual([5070, 5071, 5072, 5073, 5074, 5075]);
        });

        it('name the three eggs', () => {
            // Each key names the colour its id draws: 5077's recolour is blue, 5078's green.
            expect(['rs:birds_egg_red', 'rs:birds_egg_green', 'rs:birds_egg_blue'].map(gameId)).toEqual([5076, 5078, 5077]);
        });

        it('name every seed a nest can hold, as a real cache item', () => {
            for (const entry of SEED_NEST_CONTENTS) {
                const item = findItem(entry.item);
                expect(item).not.toBeNull();
                expect(item!.name.toLowerCase()).toMatch(/seed|acorn/);
            }
        });

        it('name every ring a nest can hold, as a real cache item', () => {
            for (const entry of RING_NEST_CONTENTS) {
                const item = findItem(entry.item);
                expect(item).not.toBeNull();
                expect(item!.name.toLowerCase()).toContain('ring');
            }
        });
    });

    describe.each([
        ['a red egg', 'rs:birds_nest_red_egg', ['rs:birds_egg_red']],
        ['seeds', 'rs:birds_nest_seeds', SEED_NEST_CONTENTS.map(entry => entry.item)],
        ["Wyson's seeds", 'rs:bird_nest', WYSONS_NEST_CONTENTS.map(entry => entry.item)],
        ['a ring', 'rs:birds_nest_ring', RING_NEST_CONTENTS.map(entry => entry.item)],
    ] as const)('a nest holding %s', (_, nestTag, possibleContents) => {
        let scene: Scene;
        let menu: Awaited<ReturnType<PlayerChannel['menuFor']>>;
        let searched: Until;
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: AT, inventory: [gameId(nestTag)] });
            const { player, time } = await scene.begin();
            menu = await player.menuFor('item:0');
            await player.click('item:0', 'Search');
            searched = await time.until({ observation: 'inventory.gained', where: { id: gameId('rs:birds_nest_empty') }, maxTicks: 4 });
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('offers Search in the inventory', () => {
            expect(menu.options).toContain('Search');
        });

        it('is left empty in its own slot', () => {
            expect(searched.matched).toBe(true);
            const emptied = ofType(searched.observations, 'inventory.gained').find(o => o.id === gameId('rs:birds_nest_empty'));
            expect(emptied?.slot).toBe(0);
        });

        it('gives up what it held', () => {
            const gained = ofType(searched.observations, 'inventory.gained').map(o => Number(o.id));
            const contents = possibleContents.map(gameId);
            expect(gained.some(id => contents.includes(id))).toBe(true);
        });

        it('says which seed was taken, and nothing of an egg or a ring', () => {
            const taken = messages(searched.observations).filter(text => text.startsWith('You take'));
            const seed = possibleContents.find(tag => truth.player.inventory.some(item => item.itemId === gameId(tag)) && SEED_TAKEN[tag]);
            expect(taken).toEqual(seed ? [`You take ${SEED_TAKEN[seed]} out of the bird's nest.`] : []);
        });

        it('really holds the empty nest and the contents', () => {
            const held = truth.player.inventory.map(item => item.itemId);
            expect(held).toContain(gameId('rs:birds_nest_empty'));
            expect(held.some(id => possibleContents.map(gameId).includes(id))).toBe(true);
            expect(held).not.toContain(gameId(nestTag));
        });
    });

    describe('a nest searched with no room for its contents', () => {
        let scene: Scene;
        let shown: string[];
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: AT, inventory: [gameId('rs:birds_nest_ring'), ...new Array(27).fill(gameId('rs:logs'))] });
            const { player, time } = await scene.begin();
            await player.click('item:0', 'Search');
            shown = await new Conversation(player, time).until("Your inventory is too full to take anything out of the bird's nest.");
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is refused', () => {
            expect(shown.join(' ')).toContain("Your inventory is too full to take anything out of the bird's nest.");
        });

        it('keeps the nest untouched', () => {
            expect(truth.player.inventory[0].itemId).toBe(gameId('rs:birds_nest_ring'));
            expect(truth.player.inventory.some(item => item.itemId === gameId('rs:birds_nest_empty'))).toBe(false);
        });
    });

    describe('a nest shaken out of a tree', () => {
        let scene: Scene;

        afterAll(async () => {
            await scene.destroy();
        });

        it('lands on a tile beside the player, and is gone after 50 ticks', async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: AT });
            const { time } = await scene.begin();
            const player = scene.world.findPlayer(scene.username)!;
            const nests = () =>
                [-1, 0, 1].flatMap(dx =>
                    [-1, 0, 1].flatMap(dy =>
                        player.instance
                            .getTileModifications(new Position(AT.x + dx, AT.y + dy, 0))
                            .mods.worldItems.map(item => [dx, dy, item.itemId]),
                    ),
                );
            dropNest(player);
            const [[dx, dy, itemId]] = nests();
            expect(Math.max(Math.abs(dx), Math.abs(dy))).toBe(1);
            expect(SEARCHABLE_NESTS.map(gameId)).toContain(itemId);
            await time.advance(48);
            expect(nests()).toHaveLength(1);
            await time.advance(4);
            expect(nests()).toEqual([]);
        });
    });
});
