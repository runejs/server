import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';
import { LATER_WORDS, unknownNames, wordsOf } from '../../../tools/examine-words';

interface Text {
    where: string;
    text: string;
    /** Out of a cache of Jagex's of 2006 or before, and so no later than it. */
    jagex: boolean;
}

/** Every examine text of the game's own things: the data files, whose lines name their source, and the item configs. */
const textsOf = (): Text[] => {
    const files = ['item', 'npc', 'object'].map(kind => `data/config/examine-${kind}-data.yaml`);
    const data = files.flatMap(file =>
        [...readFileSync(file, 'utf8').matchAll(/^- id: (\d+) # (.*)\n {2}examine: (.*)$/gm)].map(([, id, note, text]) => ({
            where: `${file} ${id} (${note})`,
            text: JSON.parse(text) as string,
            jagex: /, (377|2004scape)$/.test(note),
        })),
    );
    const filesUnder = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
            entry.isDirectory() ? filesUnder(join(dir, entry.name)) : entry.name.endsWith('.json') ? [join(dir, entry.name)] : [],
        );
    const configs = filesUnder('data/config/items').flatMap(file =>
        [...readFileSync(file, 'utf8').matchAll(/"examine": ("(?:[^"\\]|\\.)*")/g)].map(([, text]) => ({
            where: file,
            text: JSON.parse(text) as string,
            jagex: false,
        })),
    );
    return [...data, ...configs];
};

describe('the examine texts', () => {
    const texts = textsOf();
    const { npcStore, objectStore, itemStore } = new Filestore('cache', { xteas: {} }).configStore;
    const names = [npcStore.decodeNpcStore(), objectStore.decodeObjectStore(), itemStore.decodeItemStore()].flatMap(configs =>
        (configs as { name?: string | null }[]).map(config => config?.name ?? ''),
    );

    it('are there, for most of the game', () => {
        expect(texts.length).toBeGreaterThan(15_000);
        expect(texts.filter(({ jagex }) => jagex).length).toBeGreaterThan(10_000);
    });

    it('name no place, person or thing from after 2006', () => {
        expect(texts.filter(({ text }) => LATER_WORDS.test(text))).toEqual([]);
    });

    it('that are not Jagex’s of the time name nobody its cache has no word for', () => {
        // Names nothing else of 2006 has, each in the text of a thing that was there by then
        const itsOwn = [
            'AMCE',
            'Bunion',
            'Esoterican',
            'Etceterian',
            'Goody',
            "Gricoller's",
            'Herald',
            'Isle',
            'Monkeeeeeey',
            'Sanguinesti',
            'Wizzard',
        ];
        const known = wordsOf([...names, ...texts.filter(({ jagex }) => jagex).map(({ text }) => text)]);
        const strangers = texts
            .filter(({ jagex }) => !jagex)
            .map(({ where, text }) => ({ where, text, names: unknownNames(text, known).filter(name => !itsOwn.includes(name)) }))
            .filter(({ names }) => names.length > 0);
        expect(strangers).toEqual([]);
    });

    it('have no wiki’s markup left in them', () => {
        // Jagex's own has one: 'Managing Thine Kingdom for Noobes', in double apostrophes
        expect(texts.filter(({ text, jagex }) => !jagex && /\{\{|\}\}|\[\[|\]\]|''|<br|&[a-z]+;/i.test(text))).toEqual([]);
    });
});
