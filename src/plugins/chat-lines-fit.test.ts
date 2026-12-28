import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Filestore, FontName } from '@runejs/filestore';

/** How wide a line may be: the client cuts the chatbox's text there, before its scroll bar, and wraps nothing. */
const CHATBOX_WIDTH = 463;

/**
 * The 435's chatbox shows a line only as far as it is wide, so the game of 2006 broke a long one in two ("... to be teleported back where", "you came
 * from.", on film, 24 January 2007, xxWWetitUrI). Today's game wraps, and its recordings have such lines whole: one taken over from there loses its end.
 */
describe('what plugins say in the chatbox', () => {
    const font = new Filestore('cache', { xteas: {} }).fontStore.getFontByName(FontName.p12_full);
    const width = (line: string): number => [...line.replace(/<[^<>]*>/g, '')].reduce((sum, char) => sum + font.getCharWidth(char), 0);
    /** A message that is written out on the spot, a chat line and no box; what is filled in counts for nothing. */
    const MESSAGE = /(?:sendMessage|chatboxMessage)\(\s*(`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*,?\s*\)/g;
    const messages = readdirSync('src/plugins', { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts'))
        .flatMap(file =>
            [...readFileSync(join('src/plugins', file), 'utf8').matchAll(MESSAGE)].map(([, quoted]) => ({
                file,
                line: quoted
                    .slice(1, -1)
                    .replace(/\$\{[^}]*\}/g, '')
                    .replace(/\\(.)/g, '$1'),
            })),
        );

    it('fits it, line by line', () => {
        expect(messages.length).toBeGreaterThan(1_000);
        expect(messages.filter(({ line }) => width(line) > CHATBOX_WIDTH)).toEqual([]);
    });
});
