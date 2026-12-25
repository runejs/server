import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildCache } from '@engine/cache/build-cache';
import { Js5Store } from '@engine/cache/js5';
import { encodeDynamicItem } from '@engine/config/dynamic-items';
import { type EquipmentLimits, computeEquipmentLimits } from '@engine/config/equipment-limits';
import { type ItemIdentity, fromSavedItems, toSavedItems } from '@engine/world/actor/player/saved-items';
import { foldAdditions } from '../../tools/item-config/fold-edits';
import { ConfigFolder } from '../../tools/item-config/sources';
import { standaloneItemNumbers } from './dynamic-items';
import { type AdditionRequest, type ItemAddition, ItemAdditions, additionKey, isModNamespace, prepareAddition } from './item-additions';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import type { ItemEdit } from './item-edits';
import { ItemRegistry, NATIVE_ITEM_COUNT } from './item-registry';
import { liveItemProblems } from './live-item-checks';

// Several tests load every item config, some of them more than once: seconds on a machine that is busy, past the
// default five
jest.setTimeout(30_000);

const registryData = () => JSON.parse(readFileSync('data/config/item-registry.json', 'utf8'));
const MODEL_COUNT = Js5Store.open('cache').referenceTable(7).groups.size;

/** The operator's whip (docs/LIVE-ITEMS.md#items-added-live): an abyssal whip recoloured purple and gold, with its own stats. */
const PURPLE = (51 << 10) | (6 << 7) | 30;
const GOLD = (8 << 10) | (7 << 7) | 70;
const WHIP_EDIT: ItemEdit = {
    examine: "Henning's own whip. It hums with a faint purple glow.",
    weight: 0.2,
    cache: {
        name: 'Hennings whip',
        value: 250000,
        colours: [
            [0, PURPLE],
            [16, PURPLE],
            [528, GOLD],
        ],
        inventory_options: [null, 'Wield', 'Crack', null, 'Drop'],
        ground_options: [null, null, 'Take', null, 'Admire'],
        model: { zoom: 760, rotation_x: 300 },
    },
    equipment_data: {
        requirements: { skills: { attack: 20 } },
        offensive_bonuses: { slash: 95 },
        defensive_bonuses: { slash: 5 },
        skill_bonuses: { strength: 88, prayer: 2 },
    },
};
const WHIP: AdditionRequest = { namespace: 'test_pack', slug: 'test_whip', by: 'a test', clone: 'rs:abyssal_whip', edit: WHIP_EDIT };
/** The key the whip gets: its namespace and its slug. */
const KEY = 'test_pack:test_whip';

describe('the registry and items added live', () => {
    it('takes a folded live id, builds up to it, and still gives the lowest free one below it', () => {
        const registry = new ItemRegistry({ next_id: NATIVE_ITEM_COUNT, versions: { items: 1 }, hash: {}, ids: {} });
        registry.seed('rs:added', NATIVE_ITEM_COUNT + 3);
        expect(registry.nextFreeId).toBe(NATIVE_ITEM_COUNT);
        expect(registry.idEnd).toBe(NATIVE_ITEM_COUNT + 4);
        expect(registry.assign('rs:next')).toBe(NATIVE_ITEM_COUNT);
    });
});

describe('the item additions ledger', () => {
    const addition: ItemAddition = { file: 'added.json', config: {} as never };

    it('gives a noted item two ids, skipping ids in use, and keeps them in its file', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-additions-'));
        try {
            const path = join(dir, 'item-additions.json');
            const additions = ItemAdditions.load(path);
            // The one allocator: the lowest number no item holds (here a static item holds the first past the game's)
            const numbers = (skip: (id: number) => boolean) => standaloneItemNumbers(id => id === NATIVE_ITEM_COUNT || skip(id));
            const ids = additions.peek('rs:a', true, numbers);
            expect(ids).toEqual({ 'rs:a': NATIVE_ITEM_COUNT + 1, 'rs:a:noted': NATIVE_ITEM_COUNT + 2 });
            additions.add('rs:a', addition, ids);
            expect(additions.peek('rs:b', false, numbers)).toEqual({ 'rs:b': NATIVE_ITEM_COUNT + 3 });
            const reread = ItemAdditions.load(path);
            expect(reread.ids()).toEqual(ids);
            expect(reread.all()).toEqual({ 'rs:a': addition });
            expect(() => reread.add('rs:a', addition, { 'rs:a': NATIVE_ITEM_COUNT + 5 })).toThrow(/already added/);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('keeps the union of two copies, and stops on one that disagrees', () => {
        const additions = ItemAdditions.from({ next: 20001, ids: { 'rs:a': 20000 }, items: { 'rs:a': addition } });
        additions.merge({ next: 20002, ids: { 'rs:b': 20001 }, items: {} });
        expect(additions.ids()).toEqual({ 'rs:a': 20000, 'rs:b': 20001 });
        expect(Object.keys(additions.all())).toEqual(['rs:a']);
        expect(() => additions.merge({ next: 0, ids: { 'rs:a': 20004 }, items: {} })).toThrow(/disagree/);
        expect(() => additions.merge({ next: 0, ids: { 'rs:c': 9000 }, items: {} })).toThrow(/game's own/);
    });
});

describe("a live item's key", () => {
    it("is the mod's namespace, as given, and the item's slug", () => {
        expect(additionKey('promises', 'hennings_whip')).toEqual({ key: 'promises:hennings_whip' });
        for (const namespace of ['promises', '1', 'gwd-pack', 'some_author', 'a']) {
            expect(isModNamespace(namespace)).toBe(true);
        }
    });

    it('is never in a namespace the code gives a meaning of its own, nor one not written as a plain key part', () => {
        const refused = [
            'rs',
            'dq',
            'item',
            'npc',
            'object',
            'ground',
            'widget',
            'player',
            'Promises',
            'sir lancelot',
            '',
            '___note',
            '_x',
            'x_',
            '-x',
            'a.b',
        ];
        for (const namespace of refused) {
            expect(isModNamespace(namespace)).toBe(false);
        }
        expect(additionKey('Promises', 'hennings_whip').error).toMatch(/not a namespace for items/);
    });

    it("can change: the ids stay, and the old keys, the note's too, lead to the new", () => {
        const old: ItemAddition = { file: 'equipment/whips.json', config: {} as never };
        const additions = ItemAdditions.from({
            next: 20002,
            ids: { 'rs:hennings_whip': 20000, 'rs:hennings_whip:noted': 20001 },
            items: { 'rs:hennings_whip': old },
        });
        additions.rename('rs:hennings_whip', 'promises:hennings_whip', { ...old, file: 'added/promises.json' });
        expect(additions.ids()).toEqual({ 'promises:hennings_whip': 20000, 'promises:hennings_whip:noted': 20001 });
        expect(Object.keys(additions.all())).toEqual(['promises:hennings_whip']);
        expect(additions.current('rs:hennings_whip')).toBe('promises:hennings_whip');
        expect(additions.current('rs:hennings_whip:noted')).toBe('promises:hennings_whip:noted');
        // A copy from before the rename agrees with it: its old key is read as the new.
        additions.merge({ next: 20002, ids: { 'rs:hennings_whip': 20000 }, items: { 'rs:hennings_whip': old } });
        expect(additions.ids()).toEqual({ 'promises:hennings_whip': 20000, 'promises:hennings_whip:noted': 20001 });
        expect(() => additions.rename('promises:hennings_whip', 'promises:hennings_whip', old)).toThrow(/is, or was/);
        expect(() => additions.rename('rs:abyssal_whip', 'promises:x', old)).toThrow(/not an item added live/);
    });
});

describe('an item added live', () => {
    let items: Record<string, ItemDetails>;
    let limits: EquipmentLimits;
    const isSpecial = (key: string) => key === 'rs:abyssal_whip' || key === 'rs:dragon_longsword';
    // Most tests here load every item again, several times over: a second or more a load while the whole suite runs
    jest.setTimeout(60_000);

    beforeAll(async () => {
        const registry = new ItemRegistry(registryData(), { readonly: true });
        ({ items } = await loadItemConfigurations('data/config/items', registry));
        const styles = JSON.parse(readFileSync('data/config/combat-styles.json', 'utf8'));
        const sequences = Js5Store.open('cache').referenceTable(2).groups.get(12)!.children.length;
        limits = computeEquipmentLimits(Object.values(items), styles, sequences);
    });

    const prepare = (request: AdditionRequest, additions = ItemAdditions.from({ next: 20000, ids: {}, items: {} })) =>
        prepareAddition(request, {
            itemsDir: 'data/config/items',
            registered: key => key in registryData().ids,
            additions,
            items,
            modelCount: MODEL_COUNT,
        });

    /** The items once `addition` is loaded at `ids`, as the server loads them. */
    const loadWith = async (key: string, addition: ItemAddition, ids: Record<string, number>) => {
        const registry = new ItemRegistry(registryData(), { readonly: true });
        for (const [each, id] of Object.entries(ids)) {
            registry.seed(each, id);
        }
        return loadItemConfigurations('data/config/items', registry, {}, { [key]: addition.config });
    };

    it('is refused, with the reason, for what it cannot be', () => {
        const errors = (request: Partial<AdditionRequest>) =>
            prepare({ namespace: 'promises', slug: 'test_item', ...request } as AdditionRequest).errors.join(' | ');
        expect(errors({ namespace: 'rs', clone: 'rs:abyssal_whip' })).toMatch(/not a namespace for items/);
        expect(errors({ namespace: 'dq', clone: 'rs:abyssal_whip' })).toMatch(/not a namespace for items/);
        expect(errors({ namespace: '_hidden', clone: 'rs:abyssal_whip' })).toMatch(/not a namespace for items/);
        expect(errors({ slug: 'whip:noted', clone: 'rs:abyssal_whip' })).toMatch(/not an item's slug/);
        expect(errors({ slug: 'Whip', clone: 'rs:abyssal_whip' })).toMatch(/not an item's slug/);
        expect(errors({})).toMatch(/exactly one of clone/);
        expect(errors({ clone: 'rs:abyssal_whip', config: {} as never })).toMatch(/exactly one of clone/);
        expect(errors({ clone: 'rs:abyssal_whip:noted' })).toMatch(/not an item's own entry/);
        expect(errors({ clone: 'rs:abyssal_whip', edit: { cache: { model: { inventory: MODEL_COUNT } } } })).toMatch(
            /is not one the game has/,
        );
        expect(errors({ clone: 'rs:abyssal_whip', edit: { equipment_data: { equipment_slot: 'head' } } })).toMatch(/slot cannot change/);
        expect(errors({ config: { cache: { name: 'Coins of my own', stack_variants: [] } } as never })).toMatch(/stack sizes/);
        expect(errors({ config: { cache: { name: 'Shiny', textures: [[1, 2]] } } as never })).toMatch(/no texture swap/);
        expect(errors({ config: { examine: 'Nothing to draw.' } as never })).toMatch(/needs a cache block/);
    });

    it('is a whole copy of its clone with the edit laid over, put in its file', () => {
        const { addition, errors } = prepare(WHIP);
        expect(errors).toEqual([]);
        expect(addition!.file).toBe('added/test_pack.json');
        expect(addition!.by).toBe('a test');
        expect(Date.parse(addition!.created!)).not.toBeNaN();
        expect(addition!.config.examine).toBe(WHIP_EDIT.examine);
        expect(addition!.config.cache?.name).toBe('Hennings whip');
        expect(addition!.config.equipment_data?.weapon_info?.special_attack?.key).toBe('rs:abyssal_whip');
        expect(prepare({ namespace: 'promises', slug: 'test_item', config: addition!.config }).addition).toMatchObject({
            file: 'added/promises.json',
        });
    });

    it('loads at its live ids, its note too, with everything its clone had but what changed', async () => {
        const { addition } = prepare(WHIP);
        const { items: loaded } = await loadWith(KEY, addition!, { 'test_pack:test_whip': 20000, 'test_pack:test_whip:noted': 20001 });
        const whip = loaded['test_pack:test_whip'];
        expect(whip.gameId).toBe(20000);
        expect(loaded['test_pack:test_whip:noted'].gameId).toBe(20001);
        expect(loaded['test_pack:test_whip:noted'].bankNoteId).toBe(20000);
        expect(whip.name).toBe('Hennings whip');
        expect(whip.inventoryOptions).toEqual([null, 'Wield', 'Crack', null, 'Drop']);
        expect(whip.equipmentData.offensiveBonuses?.slash).toBe(95);
        expect(whip.equipmentData.skillBonuses?.strength).toBe(88);
        expect(whip.equipmentData.weaponInfo).toEqual(items['rs:abyssal_whip'].equipmentData.weaponInfo);
        expect(whip.definition.replacedColors).toEqual([
            [0, PURPLE],
            [16, PURPLE],
            [528, GOLD],
        ]);
        expect(JSON.stringify(loaded['rs:abyssal_whip'])).toBe(JSON.stringify(items['rs:abyssal_whip']));
    });

    it("is judged on what it changed: the slot's range is an error, above its best a warning", async () => {
        const judge = async (edit: ItemEdit) => {
            const { addition, errors } = prepare({ ...WHIP, edit });
            expect(errors).toEqual([]);
            const { items: loaded } = await loadWith(KEY, addition!, {
                'test_pack:test_whip': 20000,
                'test_pack:test_whip:noted': 20001,
            });
            return liveItemProblems(items['rs:abyssal_whip'], loaded['test_pack:test_whip'], limits, isSpecial);
        };
        expect(await judge({})).toEqual({ errors: [], warnings: [] });
        expect((await judge(WHIP_EDIT)).errors).toEqual([]);
        expect((await judge({ equipment_data: { offensive_bonuses: { slash: 5000 } } })).errors.join()).toMatch(
            /offensive.slash 5000 is outside/,
        );
        const best = limits.slots.main_hand;
        const highest = (group: string) =>
            Object.fromEntries(
                Object.entries(best.ranges)
                    .filter(([name]) => name.startsWith(`${group}.`) && name !== 'offensive.speed')
                    .map(([name, [, high]]) => [name.slice(group.length + 1), high]),
            );
        const strong = await judge({
            equipment_data: { skill_bonuses: highest('skill'), offensive_bonuses: highest('offensive') },
        });
        expect(strong.errors).toEqual([]);
        expect(strong.warnings.join()).toMatch(/above the best main_hand item/);
    });

    it('is judged on its weapon data: a style, animations and a special the game has', async () => {
        const judge = async (weapon: Record<string, unknown>) => {
            const { addition } = prepare({ ...WHIP, edit: { equipment_data: { weapon_info: weapon } } });
            const { items: loaded } = await loadWith(KEY, addition!, {
                'test_pack:test_whip': 20000,
                'test_pack:test_whip:noted': 20001,
            });
            return liveItemProblems(items['rs:abyssal_whip'], loaded['test_pack:test_whip'], limits, isSpecial).errors.join(' | ');
        };
        expect(await judge({ special_attack: { energy: 25, key: 'rs:dragon_longsword' } })).toBe('');
        expect(await judge({ special_attack: { energy: 25, key: 'rs:no_such_special' } })).toMatch(/no special attack the server has/);
        expect(await judge({ special_attack: { energy: 150, key: 'rs:abyssal_whip' } })).toMatch(/1 to 100/);
        expect(await judge({ style: 'no_such_style' })).toMatch(/not a weapon style/);
        expect(await judge({ animations: { attack: { slash: 1_000_000 }, block: 1659 } })).toMatch(/animation 1000000 is not one/);
        expect(await judge({ attack_range: 40 })).toMatch(/attack_range is 1 to 10/);
    });

    it('is sent as the next build encodes it once folded, and a save holding it loads the same after the fold', async () => {
        const { addition } = prepare(WHIP);
        const ids = { 'test_pack:test_whip': 20000, 'test_pack:test_whip:noted': 20001 };
        const { items: live } = await loadWith(KEY, addition!, ids);
        const identity = (byKey: Record<string, ItemDetails>): ItemIdentity => ({
            idOf: key => byKey[key]?.gameId,
            keyOf: id => Object.values(byKey).find(item => item.gameId === id)?.key,
        });
        const saved = toSavedItems(
            [
                { itemId: 20000, amount: 1 },
                { itemId: 20001, amount: 3 },
            ],
            identity(live),
        );
        expect(saved.map(item => item?.key)).toEqual(['test_pack:test_whip', 'test_pack:test_whip:noted']);

        const dir = mkdtempSync(join(tmpdir(), 'runejs-fold-additions-'));
        try {
            cpSync('data/config/items', join(dir, 'items'), { recursive: true });
            const registryPath = join(dir, 'item-registry.json');
            cpSync('data/config/item-registry.json', registryPath);
            const additionsPath = join(dir, 'item-additions.json');
            writeFileSync(additionsPath, JSON.stringify({ next: 20002, ids, items: { 'test_pack:test_whip': addition } }));

            const result = foldAdditions(new ConfigFolder(join(dir, 'items')), registryPath, additionsPath);
            expect(result).toEqual({ folded: ids, files: ['added/test_pack.json'] });
            expect(JSON.parse(readFileSync(additionsPath, 'utf8'))).toEqual({ next: 20002, ids, items: {} });
            expect(() => foldAdditions(new ConfigFolder(join(dir, 'items')), registryPath, join(dir, 'missing.json'))).toThrow(
                /No additions file/,
            );

            // Folding seeds the added ids; the lowest number free stays where it was
            const folded = ItemRegistry.load(registryPath);
            expect(folded.nextFreeId).toBe(new ItemRegistry(registryData()).nextFreeId);
            const { items: rebuilt } = await loadItemConfigurations(join(dir, 'items'), folded);
            buildCache({ sourceCacheDir: 'cache', builtCacheDir: join(dir, 'build'), items: rebuilt, registry: folded });
            const group = Js5Store.open(join(dir, 'build')).groupFiles(2, 10);
            expect(group.get(20000)!.equals(encodeDynamicItem(live['test_pack:test_whip']))).toBe(true);
            expect(group.get(20001)!.equals(encodeDynamicItem(live['test_pack:test_whip:noted']))).toBe(true);

            const unmapped: never[] = [];
            const loadedAfter = fromSavedItems(saved, 'inventory', identity(rebuilt), unmapped);
            expect(loadedAfter).toEqual([
                { itemId: 20000, amount: 1 },
                { itemId: 20001, amount: 3 },
            ]);
            expect(unmapped).toEqual([]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
