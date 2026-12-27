import { readFileSync } from 'fs';
import * as filters from '@engine/action/hook/hook-filters';
import * as config from '@engine/config/config-handler';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { ItemRegistry } from '@engine/config/item-registry';
import * as strings from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import fletching from './fletching.plugin';

let byId: Map<number, ItemDetails>;

beforeAll(async () => {
    const registry = new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')), { readonly: true });
    const { items } = await loadItemConfigurations('data/config/items', registry);
    byId = new Map(Object.values(items).map(item => [item.gameId, item as ItemDetails]));
});

beforeEach(() => {
    // The font it measures with is in the cache, which unit tests do not load
    jest.spyOn(strings, 'wrapText').mockImplementation(text => [text]);
    jest.spyOn(config, 'findItem').mockImplementation(id => byId.get(Number(id)) ?? null);
});

afterEach(() => jest.restoreAllMocks());

/** A fletcher with these stacks, and what they are told, hear and hold. */
const createFletcher = (level: number, items: [key: string, amount: number][]) => {
    const slots: ({ itemId: number; amount: number } | null)[] = items.map(([key, amount]) => ({ itemId: gameId(key), amount }));
    const amount = (itemId: number) => slots.reduce((sum, item) => sum + (item?.itemId === itemId ? item.amount : 0), 0);
    const chat: string[] = [];
    const boxes: string[] = [];
    const sounds: unknown[] = [];
    const movements: unknown[] = [];
    /** The box with two items: its widget, the two and the text. */
    const twoItems = { widget: 0, items: [] as number[], text: [] as string[] };
    const player = {
        inventory: {
            items: slots,
            has: (itemId: number) => amount(itemId) > 0,
            amount,
            findAll: (itemId: number) => slots.flatMap((item, slot) => (item?.itemId === itemId ? [slot] : [])),
            set: (slot: number, item: { itemId: number; amount: number }) => (slots[slot] = item),
            remove: (slot: number) => (slots[slot] = null),
            canFit: () => true,
        },
        skills: { getLevel: () => level, addExp: jest.fn() },
        interfaceState: { openWidget: (widget: number) => (twoItems.widget = widget) },
        outgoingPackets: {
            setItemOnWidget: (_widget: number, _child: number, itemId: number) => twoItems.items.push(itemId),
            updateWidgetString: (_widget: number, _child: number, text: string) => twoItems.text.push(text),
        },
        sendMessage: (text: string, box?: boolean) => (box ? boxes : chat).push(text),
        playSound: (sound: unknown) => sounds.push(sound),
        playAnimation: (movement: unknown) => movements.push(movement),
        removeFirstItem: (itemId: number) => (slots[slots.findIndex(item => item?.itemId === itemId)] = null),
        giveItem: (item: number | string | { itemId: number; amount: number }) => {
            slots.push(typeof item === 'object' ? item : { itemId: typeof item === 'string' ? gameId(item) : item, amount: 1 });
            return true;
        },
    };
    const use = (one: string, other: string): void => {
        const [a, b] = [gameId(one), gameId(other)];
        const hook = (
            fletching.hooks as unknown as { items: { item1: number; item2: number }[]; handler: (action: unknown) => unknown }[]
        ).find(({ items: pairs }) => pairs.some(pair => (pair.item1 === a && pair.item2 === b) || (pair.item1 === b && pair.item2 === a)))!;
        void hook.handler({ player: player as unknown as Player, usedItem: { itemId: a }, usedWithItem: { itemId: b } });
    };
    return { use, chat, boxes, sounds, movements, twoItems };
};

describe("what a fletcher below the level is told (Lost City 377's skill_fletching; review fletching)", () => {
    it('darts keep their capital (19)', () => {
        const fletcher = createFletcher(21, [
            ['rs:iron_dart_tip', 10],
            ['rs:feather', 10],
        ]);
        fletcher.use('rs:feather', 'rs:iron_dart_tip');
        expect(fletcher.boxes).toEqual(['You need a Fletching level of 22 to make Iron darts.']);
    });

    it('arrows do not', () => {
        const fletcher = createFletcher(14, [
            ['rs:iron_arrowtips', 15],
            ['rs:headless_arrow', 15],
        ]);
        fletcher.use('rs:iron_arrowtips', 'rs:headless_arrow');
        expect(fletcher.boxes).toEqual(['You need a Fletching level of 15 to make iron arrows.']);
    });

    it('tipped bolts: a box with the bolts and the tips (20)', () => {
        const fletcher = createFletcher(1, [
            ['rs:opal_bolt_tips', 10],
            ['rs:bronze_bolt', 10],
        ]);
        fletcher.use('rs:opal_bolt_tips', 'rs:bronze_bolt');
        expect(fletcher.twoItems).toEqual({
            widget: 101,
            items: [gameId('rs:bronze_bolt'), gameId('rs:opal_bolt_tips')],
            text: ['You need a Fletching level of 11 to make that kind of bolt.'],
        });
    });

    it('bolt tips (21)', () => {
        const fletcher = createFletcher(1, [
            ['rs:chisel', 1],
            ['rs:opal', 1],
        ]);
        fletcher.use('rs:chisel', 'rs:opal');
        expect(fletcher.boxes).toEqual(['You need a Fletching level of 11 to do that.']);
    });

    it('unfinished bolts, without a second s', () => {
        const fletcher = createFletcher(1, [
            ['rs:iron_bolts_unf', 10],
            ['rs:feather', 10],
        ]);
        fletcher.use('rs:feather', 'rs:iron_bolts_unf');
        expect(fletcher.boxes).toEqual(['You need a Fletching level of 39 to make iron bolts.']);
    });
});

describe('bolt tips', () => {
    it('are chiselled of a pearl with a movement of its own (OSRS 70 t2816)', () => {
        const fletcher = createFletcher(41, [
            ['rs:chisel', 1],
            ['rs:oyster_pearl', 1],
        ]);
        fletcher.use('rs:chisel', 'rs:oyster_pearl');
        expect([fletcher.movements, fletcher.sounds]).toEqual([[4470], ['rs:sound/chisel']]);
        expect(fletcher.chat).toEqual(['You use your chisel to fletch small bolt tips.']);
    });
});

describe('ogre arrows', () => {
    const begun = (stage: boolean) => {
        jest.spyOn(filters, 'questProgressOf').mockReturnValue(0 as never);
        jest.spyOn(filters, 'questStageReached').mockReturnValue(stage);
    };

    it('achey logs before the quest have a line of their own (25)', () => {
        begun(false);
        const fletcher = createFletcher(99, [
            ['rs:knife', 1],
            ['rs:achey_logs', 1],
            ['rs:chisel', 1],
            ['rs:bones_wolf', 1],
        ]);
        fletcher.use('rs:knife', 'rs:achey_logs');
        fletcher.use('rs:chisel', 'rs:bones_wolf');
        expect(fletcher.chat).toEqual([
            "You're not sure what you would make with these logs.",
            "You're not sure what you would make with these.",
        ]);
    });

    it('and below the level (26)', () => {
        begun(true);
        const fletcher = createFletcher(4, [
            ['rs:knife', 1],
            ['rs:achey_logs', 1],
            ['rs:chisel', 1],
            ['rs:bones_wolf', 1],
        ]);
        fletcher.use('rs:knife', 'rs:achey_logs');
        fletcher.use('rs:chisel', 'rs:bones_wolf');
        expect(fletcher.boxes).toEqual([
            'You need a Fletching level of 5 to make those arrow shafts.',
            'You need a Fletching level of 5 to do that.',
        ]);
    });
});

describe('one of a thing (18, 22)', () => {
    it.each([
        ['an arrow', 'rs:iron_arrowtips', 'rs:headless_arrow', 'You attach an iron arrowtip to a headless arrow.'],
        ['a feathered bolt', 'rs:feather', 'rs:bronze_bolts_unf', 'You fletch a bolt.'],
        ['a tipped bolt', 'rs:opal_bolt_tips', 'rs:bronze_bolt', 'You fletch a bolt.'],
        ['a dart', 'rs:feather', 'rs:iron_dart_tip', 'You finish making one dart.'],
    ])('%s', (_, one, other, line) => {
        const fletcher = createFletcher(99, [
            [one, 1],
            [other, 1],
        ]);
        fletcher.use(one, other);
        expect(fletcher.chat).toEqual([line]);
    });
});

it('puts heads on several arrows in the two lines of the film of 15 August 2006 (iWPhF6tUUSs)', () => {
    const fletcher = createFletcher(99, [
        ['rs:iron_arrowtips', 20],
        ['rs:headless_arrow', 20],
    ]);
    fletcher.use('rs:iron_arrowtips', 'rs:headless_arrow');
    fletcher.use('rs:iron_arrowtips', 'rs:headless_arrow');
    expect(fletcher.chat).toEqual([
        'You attach iron heads to some of your arrows.',
        'You attach arrow heads to 15 arrow shafts.',
        'You attach iron heads to some of your arrows.',
        'You attach arrow heads to 5 arrow shafts.',
    ]);
});

describe('the sounds (14, 15)', () => {
    it.each([
        ['stringing a bow', 'rs:bow_string', 'rs:shortbow_u', []],
        ['feathering darts', 'rs:feather', 'rs:iron_dart_tip', []],
        ['heading arrows', 'rs:iron_arrowtips', 'rs:headless_arrow', ['rs:sound/fletch']],
    ])('%s', (_, one, other, heard) => {
        const fletcher = createFletcher(99, [
            [one, 5],
            [other, 5],
        ]);
        fletcher.use(one, other);
        expect(fletcher.sounds).toEqual(heard);
    });
});
