import { isKnown, namesIn, namesInData } from './read';
import { type NamedAt, OWN, type Registers, faultsOf, namedInPlugins, registers } from './registers';

describe('the keys our plugins name', () => {
    let known: Registers;
    let named: NamedAt[];

    beforeAll(async () => {
        known = await registers();
        named = namedInPlugins();
    }, 120_000);

    it('are each in a register of the server, and of the kind they are asked for as', () => {
        expect(named.length).toBeGreaterThan(5_000);
        expect(faultsOf(named, known)).toEqual([]);
    });

    it('are of nothing in a register only where that is said, and somebody names them', () => {
        const keys = new Set(named.map(({ key }) => key));
        const registered = new Set(Object.values(known).flatMap(each => [...each]));
        expect(Object.keys(OWN).filter(key => !keys.has(key) || registered.has(key))).toEqual([]);
    });

    it('are at fault when they are nowhere, or something else', () => {
        const at = { file: 'a.ts', line: 1 };
        const faults = faultsOf(
            [
                { ...at, key: 'rs:bones_big', as: 'item' },
                { ...at, key: 'rs:big_bones' },
                { ...at, key: 'rs:hans', as: 'item' },
                { ...at, key: 'rs:cake', as: 'item' },
                { ...at, key: 'rs:cake', as: 'item', isExact: true },
            ],
            known,
        );
        expect(faults).toEqual([
            'a.ts:1 rs:big_bones: no register has it',
            'a.ts:1 rs:hans: asked for as item, and is none',
            'a.ts:1 rs:cake: asked for as item, and is none',
        ]);
    });
});

describe('the reading of keys', () => {
    const keysOf = (text: string) => namesIn('a.ts', text).map(({ key }) => key);

    it('finds them wherever they stand in the code, and in no comment', () => {
        expect(keysOf(`// 'rs:rope'\nconst DROPS = [{ item: 'rs:big_bones' }, ["rs:coins"]];`)).toEqual(['rs:big_bones', 'rs:coins']);
        expect(keysOf(`export default { pluginId: 'rs:banking', hooks: [] };`)).toEqual([]);
    });

    it('leaves a gap for each piece that is put in', () => {
        expect(keysOf('`rs:${metal}_key_${trim}`')).toEqual(['rs:*_key_*']);
        expect(keysOf(`'rs:grimy_' + herb`)).toEqual(['rs:grimy_*']);
        const known = new Set(['rs:steel_key_red', 'rs:grimy_ranarr']);
        expect(['rs:*_key_*', 'rs:grimy_*', 'rs:*_lock_*', 'rs:steel_key'].map(key => isKnown(key, known))).toEqual([
            true,
            true,
            false,
            false,
        ]);
    });

    it('knows what one is asked for as', () => {
        expect(namesIn('a.ts', `gameId('rs:rope'); world.spawnNpc('rs:hans', at); say('rs:rope')`).map(({ as }) => as)).toEqual([
            'item',
            'npc',
            undefined,
        ]);
        expect(namesIn('a.ts', `({ itemKey: 'rs:big_bones' })`)).toEqual([{ key: 'rs:big_bones', line: 1, as: 'item', isExact: true }]);
    });

    it('takes keys and values of data', () => {
        expect(namesInData('{"rs:a": ["rs:b", {"c": "rs:d"}], "text": "rs: is no key"}').map(({ key }) => key)).toEqual([
            'rs:a',
            'rs:b',
            'rs:d',
        ]);
    });
});
