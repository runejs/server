import { logger } from '@runejs/common';
import type * as KeptFiles from './kept-files';

const mockOnDisk = new Map<string, string>();
jest.mock('@engine/world/actor/player/save-files', () => ({ readFileOfWorld: (name: string) => mockOnDisk.get(name) ?? null }));
jest.mock('@runejs/common', () => ({ logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() } }));

const CHEST = 'party-chest.json';

describe("files of the world's that are kept with the saves", () => {
    let kept: typeof KeptFiles;
    let holds: string[];
    let fails: 'read' | 'write' | undefined;
    const keep = (): void =>
        kept.keepWithSaves(CHEST, {
            read: content => {
                if (fails === 'read') {
                    throw new Error('no chest at all');
                }
                holds = content ? JSON.parse(content) : [];
            },
            write: () => {
                if (fails === 'write') {
                    throw new Error('nobody can write this');
                }
                return JSON.stringify(holds);
            },
        });
    /** A round, as the world makes it: what was in it. */
    const round = (works = true): Record<string, string> => {
        const files = kept.filesToWrite();
        if (works) {
            files.forEach((content, name) => mockOnDisk.set(name, content));
        }
        kept.filesWere(files, works);
        return Object.fromEntries(files);
    };

    beforeEach(() => {
        jest.isolateModules(() => {
            kept = require('./kept-files');
        });
        mockOnDisk.clear();
        holds = ['whatever is in memory'];
        fails = undefined;
        jest.mocked(logger.error).mockClear();
    });

    it('are read as they are asked for, before they are ever written', () => {
        mockOnDisk.set(CHEST, '["a hat"]');
        expect(kept.isKept(CHEST)).toBe(false);
        keep();
        expect([holds, kept.isKept(CHEST), round()]).toEqual([['a hat'], true, {}]);
    });

    it("are the last one's who asked for them, read anew", () => {
        keep();
        const first = holds;
        first.push('a hat');
        round();
        keep();
        expect(holds).toEqual(['a hat']);
        holds.push('a cake');
        first.push('whatever');
        expect(round()).toEqual({ [CHEST]: '["a hat","a cake"]' });
    });

    it('are of one world, and no more kept in the next before they are asked for', () => {
        keep();
        holds.push('a hat');
        kept.forgetKeptFiles();
        expect([round(), kept.isKept(CHEST)]).toEqual([{}, false]);
    });

    it('are written once they have changed, and not again', () => {
        keep();
        expect(round()).toEqual({ [CHEST]: '[]' });
        expect(round()).toEqual({});
        holds.push('a cake');
        expect(round()).toEqual({ [CHEST]: '["a cake"]' });
        expect(round()).toEqual({});
    });

    it('are left as they are where they cannot be read, loudly', () => {
        mockOnDisk.set(CHEST, 'half a che');
        fails = 'read';
        keep();
        fails = undefined;
        expect([round(), kept.isKept(CHEST), mockOnDisk.get(CHEST)]).toEqual([{}, false, 'half a che']);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('CANNOT BE READ'));
    });

    it('are left out where they cannot be written, and are not to be used until they are', () => {
        keep();
        round();
        holds.push('a cake');
        fails = 'write';
        expect([round(), kept.isKept(CHEST)]).toEqual([{}, false]);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('CANNOT BE WRITTEN'));
        fails = undefined;
        expect([round(), kept.isKept(CHEST)]).toEqual([{ [CHEST]: '["a cake"]' }, true]);
    });

    it('are not to be used after a round that failed, and are in the next again', () => {
        keep();
        round();
        holds.push('a cake');
        round(false);
        expect(kept.isKept(CHEST)).toBe(false);
        expect([round(), kept.isKept(CHEST)]).toEqual([{ [CHEST]: '["a cake"]' }, true]);
    });

    it('have a name of small letters, which cannot lead out of their folder', () => {
        for (const name of ['../henning.json', 'Party.json', 'party', 'a/b.json']) {
            expect(() => kept.keepWithSaves(name, { read: () => undefined, write: () => '' })).toThrow('is named in small letters');
        }
    });
});
