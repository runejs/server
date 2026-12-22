import { readFileSync } from 'fs';
import { join } from 'path';
import { readPack, walk } from '../npc-combat-import';

export type Kind = 'object' | 'npc' | 'item';
const TYPES: Record<Kind, string> = { object: 'loc', npc: 'npc', item: 'obj' };

/**
 * The examine texts of Jagex's own cache of revision 377 (May 2006), the last ones to hold them: after it the server sent
 * them, as ours does. Read from Lost City's configs, by id, with the name each had there: what it unpacked of 377, a good part of it
 * since sorted into files of their own. Its other unpacked revisions are left out.
 */
export class Texts377 {
    private readonly byId: Record<Kind, Map<number, { name: string; text: string }>>;

    public constructor(source: string) {
        const read = (kind: Kind): Map<number, { name: string; text: string }> => {
            const ids = readPack(join(source, 'pack', `${TYPES[kind]}.pack`));
            const texts = new Map<number, { name: string; text: string }>();
            const files = walk(join(source, 'scripts'), `.${TYPES[kind]}`).filter(file => !/_unpack\/(?!377\/)/.test(file));
            for (const block of files.flatMap(file => readFileSync(file, 'utf8').split(/^(?=\[)/m))) {
                const id = ids.get(block.match(/^\[(.+)\]/)?.[1] ?? '');
                const text = block.match(/^desc=(.+)$/m)?.[1].trim();
                if (id !== undefined && text) {
                    texts.set(id, { name: block.match(/^name=(.*)$/m)?.[1].trim() ?? '', text });
                }
            }
            return texts;
        };
        this.byId = { object: read('object'), npc: read('npc'), item: read('item') };
    }

    /** Every text it has of a kind. */
    public all(kind: Kind): string[] {
        return [...this.byId[kind].values()].map(({ text }) => text);
    }

    /** The texts of everything of a name, whatever its id. */
    public byName(kind: Kind, name: string): string[] {
        return [...this.byId[kind].values()].filter(found => sameText(found.name, name)).map(({ text }) => text);
    }

    /** The text of a thing that is still called what it was, or undefined: an id may have been given to something else since. */
    public of(kind: Kind, id: number, name: string): string | undefined {
        const found = this.byId[kind].get(id);
        return found && sameText(found.name, name) ? found.text : undefined;
    }
}

/** Two texts but for case, punctuation, spaces and markup, in which sources differ among themselves. */
export const sameText = (a: string, b: string): boolean => {
    const plain = (text: string): string =>
        text
            .replace(/<[^>]+>|@\w{3}@/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
    return plain(a) === plain(b);
};
