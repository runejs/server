import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { decodeItemFile } from '@engine/cache/item-codec';
import {
    DYNAMIC_ITEM_IDS,
    DynamicItemLedger,
    DynamicItems,
    PROVISIONAL_ITEM_IDS,
    ProvisionalItemIds,
    encodeDynamicItem,
    resolveDynamicItem,
} from './dynamic-items';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import { ItemRegistry } from './item-registry';

const GRAIL = {
    key: 'dq:test/lancelot_grail',
    clone: 'rs:steel_med_helm',
    name: "Lancelot's grail",
    examine: 'It looks a great deal like a polished helmet.',
    colours: [[61, 5652]] as [number, number][],
    options: ['Polish', null, null, null, 'Drop'],
    wearable: false,
};

describe('items added while the server runs', () => {
    let items: Record<string, ItemDetails>;
    let itemIds: Record<number, string>;
    let dir: string;

    beforeAll(async () => {
        ({ items, itemIds } = await loadItemConfigurations(
            'data/config/items',
            ItemRegistry.load('data/config/item-registry.json', { readonly: true }),
        ));
    });
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'runejs-ledger-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    describe('a clone', () => {
        it('is the clone with its own name, examine, colours and options, untradeable and never noted', () => {
            const helm = items['rs:steel_med_helm'];
            const grail = resolveDynamicItem(GRAIL, helm, 30000);
            expect(grail.key).toBe(GRAIL.key);
            expect(grail.gameId).toBe(30000);
            expect(grail.name).toBe("Lancelot's grail");
            expect(grail.examine).toBe(GRAIL.examine);
            expect(grail.tradable).toBe(false);
            expect(grail.bankNoteId).toBeUndefined();
            expect(grail.definition.bankNoteId).toBeUndefined();
            expect(grail.definition.replacedColors).toEqual([[61, 5652]]);
            expect(grail.definition.model2d).toEqual(helm.definition.model2d);
            expect(grail.definition.model3d).toEqual(helm.definition.model3d);
            expect(grail.weight).toBe(helm.weight);
        });

        it('that is not wearable has no equipment data and no Wear option, and the helm is untouched', () => {
            const helm = items['rs:steel_med_helm'];
            const grail = resolveDynamicItem({ ...GRAIL, options: undefined }, helm, 30000);
            expect(grail.equipmentData).toBeUndefined();
            expect(grail.definition.widgetOptions?.map(o => o?.toLowerCase())).not.toContain('wear');
            expect(helm.equipmentData).toBeDefined();
            expect(helm.definition.widgetOptions).toContain('Wear');
        });

        it('encodes to the bytes the client decodes it from', () => {
            const grail = resolveDynamicItem(GRAIL, items['rs:steel_med_helm'], 30000);
            const decoded = decodeItemFile(30000, encodeDynamicItem(grail));
            expect(decoded.name).toBe("Lancelot's grail");
            expect(decoded.widgetOptions).toEqual(['Polish', null, null, null, 'Drop']);
            expect(decoded.replacedColors).toEqual([[61, 5652]]);
        });
    });

    describe('the ledger', () => {
        it('gives a key the next id once, writes it, and gives it the same id after a restart', () => {
            const path = join(dir, 'ids.json');
            const ledger = DynamicItemLedger.load(path);
            expect(ledger.allocate('dq:a/one')).toBe(DYNAMIC_ITEM_IDS.first);
            expect(ledger.allocate('dq:a/two')).toBe(DYNAMIC_ITEM_IDS.first + 1);
            expect(ledger.allocate('dq:a/one')).toBe(DYNAMIC_ITEM_IDS.first);
            const again = DynamicItemLedger.load(path);
            expect(again.idOf('dq:a/two')).toBe(DYNAMIC_ITEM_IDS.first + 1);
            expect(again.allocate('dq:a/three')).toBe(DYNAMIC_ITEM_IDS.first + 2);
        });

        it('loses nothing when an older copy is written over it (a canon push from a stale checkout)', () => {
            const path = join(dir, 'ids.json');
            const ledger = DynamicItemLedger.load(path);
            ledger.allocate('dq:a/one');
            const older = readFileSync(path, 'utf8');
            ledger.allocate('dq:a/two');
            writeFileSync(path, older);
            ledger.reload();
            expect(ledger.idOf('dq:a/two')).toBe(DYNAMIC_ITEM_IDS.first + 1);
            expect(ledger.allocate('dq:a/three')).toBe(DYNAMIC_ITEM_IDS.first + 2);
            expect(JSON.parse(readFileSync(path, 'utf8')).items['dq:a/two']).toBe(DYNAMIC_ITEM_IDS.first + 1);
        });

        it('refuses a copy that gives a key another id, or an id another key', () => {
            const path = join(dir, 'ids.json');
            const ledger = DynamicItemLedger.load(path);
            ledger.allocate('dq:a/one');
            writeFileSync(path, JSON.stringify({ next: { item: 30005 }, items: { 'dq:a/other': DYNAMIC_ITEM_IDS.first } }));
            expect(() => ledger.reload()).toThrow(/disagrees/);
            expect(() => ledger.allocate('dq:a/new')).toThrow(/disagrees/);
        });

        it('continues from wherever its file says, so nothing depends on where the range starts', () => {
            const path = join(dir, 'ids.json');
            const start = DYNAMIC_ITEM_IDS.first + 1 + Math.floor(Math.random() * 20000);
            writeFileSync(path, JSON.stringify({ next: { item: start }, items: {} }));
            expect(DynamicItemLedger.load(path).allocate('dq:a/one')).toBe(start);
        });
    });

    describe('declared items', () => {
        const fresh = () => {
            const copyItems = { ...items };
            const copyIds = { ...itemIds };
            return {
                dynamic: new DynamicItems(DynamicItemLedger.load(join(dir, 'ids.json')), new ProvisionalItemIds(), copyItems, copyIds),
                copyItems,
                copyIds,
            };
        };

        it('are items like any other once declared: found by key and by id', () => {
            const { dynamic, copyItems, copyIds } = fresh();
            const { item, problems } = dynamic.declare(GRAIL, true);
            expect(problems).toEqual([]);
            expect(copyItems[GRAIL.key]).toBe(item);
            expect(copyIds[item!.gameId]).toBe(GRAIL.key);
            expect(item!.gameId).toBe(DYNAMIC_ITEM_IDS.first);
        });

        it('get a provisional id while not canon, and their permanent one, with the old id gone, at merge', () => {
            const { dynamic, copyIds } = fresh();
            const moves: [number, number | undefined][] = [];
            dynamic.onChange((item, previous) => moves.push([item.gameId, previous]));
            const staged = dynamic.declare(GRAIL, false).item!;
            expect(staged.gameId).toBe(PROVISIONAL_ITEM_IDS.first);
            expect(dynamic.ledger.idOf(GRAIL.key)).toBeUndefined();
            const merged = dynamic.declare(GRAIL, true).item!;
            expect(merged.gameId).toBe(DYNAMIC_ITEM_IDS.first);
            expect(copyIds[PROVISIONAL_ITEM_IDS.first]).toBeUndefined();
            expect(moves).toEqual([
                [PROVISIONAL_ITEM_IDS.first, undefined],
                [DYNAMIC_ITEM_IDS.first, PROVISIONAL_ITEM_IDS.first],
            ]);
        });

        it('that never became canon can be withdrawn; canon ones cannot', () => {
            const { dynamic, copyItems } = fresh();
            dynamic.declare({ ...GRAIL, key: 'dq:test/draft' }, false);
            dynamic.withdraw('dq:test/draft');
            expect(copyItems['dq:test/draft']).toBeUndefined();
            dynamic.declare(GRAIL, true);
            dynamic.withdraw(GRAIL.key);
            expect(copyItems[GRAIL.key]).toBeDefined();
        });

        it('may be renamed, but not turned into a copy of something else once canon', () => {
            const { dynamic } = fresh();
            dynamic.declare(GRAIL, true);
            expect(dynamic.declare({ ...GRAIL, name: 'A polished helmet' }, true).item!.name).toBe('A polished helmet');
            expect(dynamic.declare({ ...GRAIL, clone: 'rs:bowl' }, true).problems.join()).toMatch(/cannot change/);
        });

        it('are refused with reasons before any id is spent', () => {
            const { dynamic } = fresh();
            expect(dynamic.declare({ ...GRAIL, clone: 'rs:no_such_item' }, true).problems.join()).toMatch(/not an item/);
            expect(dynamic.declare({ ...GRAIL, key: 'rs:steel_med_helm' }, true).problems.join()).toMatch(/already an item/);
            expect(dynamic.declare({ ...GRAIL, colours: [[61, 70000]] }, true).problems.join()).toMatch(/0 to 65535/);
            expect(dynamic.ledger.idOf(GRAIL.key)).toBeUndefined();
        });
    });
});
