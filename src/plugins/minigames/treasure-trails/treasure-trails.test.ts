import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import * as furniture from '../../../../data/config/furniture.json';
import * as items from '../../../../data/config/item-registry.json';
import * as npcs from '../../../../data/config/npc-registry.json';
import { type Scroll, drawScroll, levels } from './scrolls';
import { drawRewards, endsAfter } from './trail';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {}, questMap: { 'rs:priest_in_peril': {} } }));
jest.mock('@engine/config/config-handler', () => ({
    widgets: {},
    gameId: (key: string) => (jest.requireActual('../../../../data/config/item-registry.json').ids as Record<string, number>)[key],
}));

/** Rolls in turn, and the last one ever after. */
const rolling =
    (...rolls: number[]) =>
    () =>
        rolls.length > 1 ? rolls.shift()! : rolls[0];

const { easy } = levels;

describe('the scrolls of level 1', () => {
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

    it('say or show where to go, and send there in one way', () => {
        const ways = ({ search, dig, talk }: Scroll): number => [search, dig, talk].filter(Boolean).length;
        expect(easy.scrolls.filter(({ text, map }) => (text === undefined) === (map === undefined))).toEqual([]);
        expect(easy.scrolls.filter(scroll => ways(scroll) !== 1)).toEqual([]);
        const known = npcs.ids as Record<string, number>;
        expect(easy.scrolls.filter(({ talk }) => talk && known[talk.npc] === undefined)).toEqual([]);
    });

    it('send to something our map has there, that is searched or opened', () => {
        const wrong = easy.scrolls.flatMap(({ scroll, search }) => {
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
            const searched = [furniture.search.crate, furniture.search.boxes].some(({ objects }) => objects.includes(object));
            return there && opens !== searched ? [] : [scroll];
        });
        expect(wrong).toEqual([]);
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

    it('gives a rare piece one time in 71, and else one of the ordinary ones, as many as it says', () => {
        const first = (...rolls: number[]) => drawRewards({ ...easy.rewards, least: 1, most: 1 }, rolling(0, ...rolls))[0];
        expect(first(1 / 71 - 0.0001, 0)).toEqual({ itemId: items.ids['rs:black_full_helm_t'], amount: 1 });
        expect(first(1 / 71, 0, 0, 0)).toEqual({ itemId: items.ids['rs:coins'], amount: 50 });
        expect(first(0.5, 0, 0, 0.9999)).toEqual({ itemId: items.ids['rs:coins'], amount: 200 });
    });
});

describe('who drops them', () => {
    it('are the creatures of tip.it, October 2006, and those like them', () => {
        const root = join(__dirname, '../../../../data/config/npcs');
        const files = readdirSync(root, { recursive: true })
            .map(String)
            .filter(name => name.endsWith('.json'));
        const droppers = new Set<string>();
        const visit = (node: unknown, key: string): void => {
            if (Array.isArray(node)) {
                node.forEach(each => visit(each, key));
            } else if (node && typeof node === 'object') {
                for (const [name, value] of Object.entries(node)) {
                    if (name === 'drop_table' && (value as { maker?: string }[]).some(({ maker }) => maker === 'rs:clue_scroll_easy')) {
                        droppers.add(key);
                    }
                    visit(value, name.startsWith('rs:') ? name : key);
                }
            }
        };
        files.forEach(name => visit(JSON.parse(readFileSync(join(root, name), 'utf8')), name));
        const some = [
            'man',
            'goblin',
            'barbarian_woman',
            'al_kharid_warrior',
            'thug',
            'rogue',
            'farmer',
            'rock_crab',
            'h_a_m_guard',
            'banshee',
        ];
        expect(some.filter(name => !droppers.has(`rs:${name}`))).toEqual([]);
        expect(['guard', 'chicken', 'green_dragon', 'cow'].filter(name => droppers.has(`rs:${name}`))).toEqual([]);
    });
});
