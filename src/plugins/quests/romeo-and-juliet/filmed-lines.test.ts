import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { wrapDialogueText } from '@engine/world/actor/dialogue-lines';
import { FILMED } from './filmed-lines';

// The client's own fonts: where a line breaks is what is tested
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

/** Every piece of text in the quest's own files, as it is written there, by its words alone. */
const written = new Map<string, string[]>();
for (const file of readdirSync(__dirname).filter(
    name => name.endsWith('.ts') && !name.startsWith('filmed-lines') && !name.endsWith('.test.ts'),
)) {
    for (const [, text] of readFileSync(join(__dirname, file), 'utf-8').matchAll(/`((?:[^`\\]|\\.)*)`/g)) {
        const line = text.replace(/\\n/g, '\n');
        const words = line.replace(/\n/g, ' ');
        written.set(words, [...(written.get(words) ?? []), line]);
    }
}

describe('Romeo & Juliet, as filmed', () => {
    it('has every line of the film word for word', () => {
        expect(FILMED.map(([, box]) => box.replace(/\|/g, ' ')).filter(line => !written.has(line))).toEqual([]);
    });

    it('breaks them where the film does', () => {
        const otherwise = FILMED.filter(([, box]) => box.includes('|')).flatMap(([time, box]) => {
            // Each has a head or an item beside it
            const ours = (written.get(box.replace(/\|/g, ' ')) ?? []).map(line => wrapDialogueText(line, 'ACTOR').join('|'));
            return ours.includes(box) ? [] : [{ time, film: box, ours }];
        });
        expect(otherwise).toEqual([]);
    });
});
