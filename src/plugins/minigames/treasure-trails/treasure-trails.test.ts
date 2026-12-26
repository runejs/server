import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import * as furniture from '../../../../data/config/furniture.json';
import * as items from '../../../../data/config/item-registry.json';
import * as npcs from '../../../../data/config/npc-registry.json';
import { beside, mixed, slid, whole } from './puzzle.plugin';
import { type Scroll, drawScroll, levels } from './scrolls';
import { coordinatesOf, pickedUp, turned } from './sextant.plugin';
import { drawRewards, endsAfter } from './trail';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {}, questMap: { 'rs:priest_in_peril': {}, 'rs:jungle_potion': {} } }));
jest.mock('@engine/config/config-handler', () => ({
    widgets: {},
    gameId: (key: string) => (jest.requireActual('../../../../data/config/item-registry.json').ids as Record<string, number>)[key],
}));

/** Rolls in turn, and the last one ever after. */
const rolling =
    (...rolls: number[]) =>
    () =>
        rolls.length > 1 ? rolls.shift()! : rolls[0];

const { easy, medium, hard } = levels;

describe('the scrolls', () => {
    let store: Filestore;
    beforeAll(async () => {
        store = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
    });
    const span = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const nameOf = (id: number): string | null => store.configStore.itemStore.getItem(id)!.name;

    it("are the cache's, each once, with the casket of each that is dug for", () => {
        // Jagex's names have trail_clue_easy_… for these (Lost City 377's pack), and for no others
        const ids = [...span(2677, 2720), ...span(3490, 3519), ...span(7236, 7238)].filter(id => nameOf(id) === 'Clue scroll');
        expect(easy.scrolls.map(({ scroll }) => scroll)).toEqual(ids);
        expect(ids).toHaveLength(68);
        const dug = easy.scrolls.filter(({ dig }) => dig);
        expect(dug.map(({ scroll }) => scroll)).toEqual([2713, 2716, 2719, 3510, 3516, 3518, 7236]);
        expect(dug.filter(({ casket }) => nameOf(casket!) !== 'Casket')).toEqual([]);
    });

    it("are the cache's of level 2 too, but for the one map nobody was ever given", () => {
        const ids = [...span(2801, 2858), ...span(3582, 3618), ...span(7274, 7317)].filter(
            id => nameOf(id) === 'Clue scroll' && id !== 2829,
        );
        expect(medium.scrolls.map(({ scroll }) => scroll)).toEqual(ids);
        expect(ids).toHaveLength(80);
        expect(medium.scrolls.filter(({ dig, casket }) => dig && nameOf(casket!) !== 'Casket')).toEqual([]);
        expect(medium.scrolls.filter(({ search }) => search?.lock && nameOf(search.lock.key) !== 'Key')).toEqual([]);
        expect(medium.scrolls.filter(({ talk }) => talk?.challenge && nameOf(talk.challenge.scroll) !== 'Challenge scroll')).toEqual([]);
    });

    it("are the cache's of level 3 too", () => {
        const ids = [2722, ...span(2723, 2799), ...span(3520, 3581), ...span(7239, 7272)].filter(id => nameOf(id) === 'Clue scroll');
        expect(hard.scrolls.map(({ scroll }) => scroll)).toEqual(ids);
        expect(ids).toHaveLength(87);
        expect(hard.scrolls.filter(({ dig, casket }) => dig && nameOf(casket!) !== 'Casket')).toEqual([]);
        expect(hard.scrolls.filter(({ talk }) => talk?.puzzle && nameOf(talk.puzzle.box) !== 'Puzzle box')).toEqual([]);
        expect(hard.scrolls.filter(({ talk }) => talk?.challenge && nameOf(talk.challenge.scroll) !== 'Challenge scroll')).toEqual([]);
        expect(hard.scrolls.filter(({ sextant, guardian }) => sextant !== (guardian !== undefined || undefined))).toEqual([]);
    });

    it('have coordinates that are those of their spots, by the sextant', () => {
        const written = [...medium.scrolls, ...hard.scrolls].filter(({ sextant }) => sextant);
        expect(written).toHaveLength(65);
        const shown = ({ dig }: Scroll) => coordinatesOf(dig!).map(part => part.replace(',', '').replace(/\b(\d)\b/g, '0$1'));
        expect(written.filter(scroll => shown(scroll).join() !== scroll.text!.join()).map(({ scroll }) => scroll)).toEqual([]);
    });

    const all = [...easy.scrolls, ...medium.scrolls, ...hard.scrolls];

    it('say or show where to go, and send there in one way', () => {
        const ways = ({ search, dig, talk }: Scroll): number => [search, dig, talk].filter(Boolean).length;
        expect(all.filter(({ text, map }) => (text === undefined) === (map === undefined))).toEqual([]);
        expect(all.filter(scroll => ways(scroll) !== 1)).toEqual([]);
        const known = npcs.ids as Record<string, number>;
        expect(all.filter(({ talk }) => talk && [talk.npc].flat().some(key => known[key] === undefined))).toEqual([]);
    });

    it('send to somebody who is there: by every form the player may see of them, and never to one a quest has yet to bring without that quest', () => {
        const known = npcs.ids as Record<string, number>;
        const cache = new Map(store.configStore.npcStore.decodeNpcStore().map(npc => [npc.gameId, npc]));
        const spawns = join('data', 'config', 'npc-spawns');
        const placed = readdirSync(spawns, { recursive: true, encoding: 'utf8' })
            .filter(file => file.endsWith('.json'))
            .flatMap(file => JSON.parse(readFileSync(join(spawns, file), 'utf8')) as { npc: string }[])
            .flatMap(spawn => (known[spawn.npc] === undefined ? [] : [known[spawn.npc]]));
        const shifting = [...new Set(placed)].map(id => cache.get(id)?.childrenIds ?? []).filter(forms => forms.length);
        const wrong = all.flatMap(({ scroll, talk, quest }) => {
            if (!talk) {
                return [];
            }
            const named = [talk.npc].flat().map(key => known[key]);
            const shown = shifting.filter(forms => forms.some(form => named.includes(form)));
            const namesake = (form: number): boolean => form > 0 && cache.get(form)?.name === cache.get(named[0])?.name;
            const unnamed = shown.flat().filter(form => namesake(form) && !named.includes(form));
            const always = named.some(id => placed.includes(id)) || shown.some(forms => forms.every(namesake));
            return [
                ...(shown.length || always ? [] : [`${scroll}: nobody`]),
                ...(unnamed.length ? [`${scroll}: ${unnamed}`] : []),
                ...(always || quest ? [] : [`${scroll}: not there for all`]),
            ];
        });
        expect(wrong).toEqual([]);
    });

    it('send to something our map has there, that is searched or opened', () => {
        const wrong = all.flatMap(({ scroll, search }) => {
            if (!search) {
                return [];
            }
            const { object, x, y, level } = search;
            // What the map file has over a bridge stands a level down, as the engine has it (chunk-manager.ts)
            const bridge = (store.regionStore.getMapFile(x >> 6, y >> 6)!.tileSettings[1][x & 63][y & 63] & 2) === 2;
            const there = store.regionStore
                .getLandscapeFile(x >> 6, y >> 6)!
                .landscapeObjects.some(
                    each => each.objectId === object && each.x === x && each.y === y && each.level - (bridge ? 1 : 0) === level,
                );
            const opens = [...furniture.opens.chests, ...furniture.opens.drawers].some(({ closed }) => closed === object);
            const options = (store.configStore.objectStore.getObject(object)!.options ?? []).map(option => option?.toLowerCase());
            return there && (opens || options.includes('search')) && (opens || !search.lock) ? [] : [scroll];
        });
        // 7303's, in the desert's mining camp, has no option before The Tourist Trap, which it waits for
        expect(wrong).toEqual([7303]);
    });

    it("keep Gabooty's from who has not done Jungle Potion", () => {
        const drawn = (done: boolean): Set<number> => {
            const player = { hasQuestRequirement: () => done } as never;
            return new Set(medium.scrolls.map((_, i) => drawScroll(player, 'medium', () => i / medium.scrolls.length).scroll));
        };
        expect([drawn(false), drawn(true)].map(scrolls => scrolls.has(7276))).toEqual([false, true]);
    });

    it('keep the one in Canifis from who cannot get there', () => {
        const drawn = (done: boolean): number => drawScroll({ hasQuestRequirement: () => done } as never, 'easy', () => 0.9999).scroll;
        expect([drawn(false), drawn(true)]).toEqual([7236, 7238]);
    });
});

describe('a trail of level 1', () => {
    it('has two to four scrolls', () => {
        const length = (coin: number): number => [1, 2, 3, 4, 5].find(steps => endsAfter(steps, easy.mostSteps, () => coin))!;
        expect([length(0), length(0.99)]).toEqual([2, 4]);
        expect(endsAfter(3, easy.mostSteps, () => 0)).toBe(true);
    });

    it('ends on two to four rewards that are things there are', () => {
        const known = items.ids as Record<string, number>;
        const { ordinary, rare } = easy.rewards;
        expect([...rare, ...ordinary.flat().map(({ item }) => item)].filter(key => known[key] === undefined)).toEqual([]);
        expect([ordinary.length, rare.length]).toEqual([29, 30]);
        const count = (roll: number): number => drawRewards(easy.rewards, rolling(roll, 0.5)).length;
        expect([count(0), count(0.99)]).toEqual([2, 4]);
    });

    it('gives a rare piece one time in 47, and else one of the ordinary ones, as many as it says', () => {
        const first = (...rolls: number[]) => drawRewards({ ...easy.rewards, least: 1, most: 1 }, rolling(0, ...rolls))[0];
        expect(first(1 / 47 - 0.0001, 0)).toEqual({ itemId: items.ids['rs:black_full_helm_t'], amount: 1 });
        expect(first(1 / 47, 0, 0, 0)).toEqual({ itemId: items.ids['rs:coins'], amount: 50 });
        expect(first(0.5, 0, 0, 0.9999)).toEqual({ itemId: items.ids['rs:coins'], amount: 200 });
    });
});

describe('who drops them', () => {
    const root = join(__dirname, '../../../../data/config/npcs');
    const files = readdirSync(root, { recursive: true })
        .map(String)
        .filter(name => name.endsWith('.json'));

    const droppersOf = (level: string): Set<string> => {
        const droppers = new Set<string>();
        const visit = (node: unknown, key: string): void => {
            if (Array.isArray(node)) {
                node.forEach(each => visit(each, key));
            } else if (node && typeof node === 'object') {
                for (const [name, value] of Object.entries(node)) {
                    if (name === 'drop_table' && (value as { maker?: string }[]).some(({ maker }) => maker === `rs:clue_scroll_${level}`)) {
                        droppers.add(key);
                    }
                    visit(value, name.startsWith('rs:') ? name : key);
                }
            }
        };
        files.forEach(name => visit(JSON.parse(readFileSync(join(root, name), 'utf8')), name));
        return droppers;
    };
    const EASY =
        'man goblin barbarian_woman al_kharid_warrior thug rogue farmer rock_crab h_a_m_guard banshee minotaur minotaur:4406 goblin:4409';
    const MEDIUM = 'guard guard:1076 tribesman jogre ice_warrior paladin catablepon catablepon:4398 catablepon:4399';
    const HARD = 'green_dragon blue_dragon red_dragon black_dragon greater_demon hellhound jelly ankou cyclops:4291';

    it.each([
        ['easy', EASY, `${MEDIUM} ${HARD} chicken cow`],
        ['medium', MEDIUM, `${EASY} ${HARD} chicken cow`],
        ['hard', HARD, `${EASY} ${MEDIUM} chicken cow`],
    ])('are the creatures of tip.it, October 2006, and those like them: %s', (level, some, others) => {
        const droppers = droppersOf(level);
        expect(some.split(' ').filter(name => !droppers.has(`rs:${name}`))).toEqual([]);
        expect(others.split(' ').filter(name => droppers.has(`rs:${name}`))).toEqual([]);
    });
});

describe('the sextant', () => {
    const [UP, DOWN, NEEDLE_UP, NEEDLE_DOWN] = [4, 5, 6, 7];

    it('can always be set right, wherever it is as it is picked up', () => {
        for (let frame = 0; frame < 15; frame++) {
            for (let sun = 0; sun < 60; sun++) {
                for (const last of [0, 0.9999]) {
                    let view = pickedUp(false, rolling(frame / 15 + 0.001, sun / 60 + 0.001, last));
                    while (view.horizon !== 0) {
                        view = turned(view, view.horizon < 0 ? UP : DOWN);
                    }
                    for (let presses = 0; view.sun !== 0; presses++) {
                        expect(presses).toBeLessThan(60);
                        const next = turned(view, view.sun < 0 ? NEEDLE_UP : NEEDLE_DOWN);
                        expect(next).not.toBe(view);
                        view = next;
                    }
                }
            }
        }
    });

    it('gives degrees and minutes from the Observatory', () => {
        expect(coordinatesOf({ x: 3160, y: 3251 })).toEqual(['2 degrees, 48 minutes North', '22 degrees, 30 minutes East']);
        expect(coordinatesOf({ x: 2383, y: 3158 })).toEqual(['0 degrees, 5 minutes South', '1 degrees, 46 minutes West']);
    });
});

describe('a puzzle box', () => {
    const pieces = (board: (number | null)[]): (number | null)[] => [...board].sort((one, other) => (one ?? 0) - (other ?? 0));

    it('has all its pieces, mixed by moves that can be taken back', () => {
        let seed = 7;
        const roll = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (const picture of ['castle', 'tree', 'troll'] as const) {
            const board = mixed(picture, roll);
            expect(board).not.toEqual(whole(picture));
            expect(pieces(board)).toEqual(pieces(whole(picture)));
            expect(board.filter(piece => piece === null)).toHaveLength(1);
        }
    });

    it('lets a piece slide into the hole from beside it, along its row or column only', () => {
        const board = whole('castle');
        expect(beside(24).sort()).toEqual([19, 23]);
        expect(beside(5).sort((one, other) => one - other)).toEqual([0, 6, 10]);
        const next = slid(board, 23);
        expect([next[23], next[24]]).toEqual([null, board[23]]);
        expect(slid(next, 24)).toEqual(board);
        expect(slid(board, 18)).toBe(board);
        // The hole at the start of a row is not beside the piece at the end of the row above
        const cornered = [...board];
        [cornered[20], cornered[24]] = [null, board[20]];
        expect(slid(cornered, 19)).toBe(cornered);
    });
});
