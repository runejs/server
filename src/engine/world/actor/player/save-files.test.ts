import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { logger } from '@runejs/common';
import { finishSaves, readSave, saveExists, tidySaves, writeSave, writeTogether } from './save-files';

/** A disk that takes so many changes more and then none, as a server that is killed; or fails one of them; or never lets one file be replaced. */
const mockDisk = { folder: '', left: Number.POSITIVE_INFINITY, fails: -1, never: '' };
const mockChange = (to: string): void => {
    if (mockDisk.fails-- === 0 || mockDisk.left <= 0 || (mockDisk.never && to.endsWith(mockDisk.never))) {
        throw new Error('the disk refuses');
    }
    mockDisk.left--;
};
jest.mock('fs', () => {
    const fs = jest.requireActual('fs');
    return {
        ...fs,
        writeFileSync: (file: string, content: string) => {
            mockChange(file);
            fs.writeFileSync(file, content);
        },
        renameSync: (from: string, to: string) => {
            mockChange(to);
            fs.renameSync(from, to);
        },
        rmSync: (file: string, options: object) => {
            mockChange(file);
            fs.rmSync(file, options);
        },
    };
});
jest.mock('@server/game/game-server', () => ({
    get serverConfig() {
        return { playerSavePath: mockDisk.folder };
    },
}));
jest.mock('@runejs/common', () => ({ logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() } }));

const PLAYERS = Array.from({ length: 10 }, (_, at) => `Player_${at}`);
const saves = (said: string, players = PLAYERS): Map<string, string> => new Map(players.map(name => [name, `${name} ${said}`]));
/** What each save says after its player's name, each once. */
const say = (players = PLAYERS): string[] => [...new Set(players.map(name => readSave(name)?.slice(name.length + 1) ?? 'nothing'))];
const works = (): void => void Object.assign(mockDisk, { left: Number.POSITIVE_INFINITY, fails: -1, never: '' });
const lyingAbout = (): string[] => readdirSync(mockDisk.folder).filter(file => file.endsWith('.new'));
/** A save each beside its place, the small file and its place, each save in its place, and the small file away. */
const CHANGES = PLAYERS.length + 2 + PLAYERS.length + 1;

describe('the saves of everybody, written together', () => {
    beforeEach(() => {
        works();
        mockDisk.folder = mkdtempSync(join(tmpdir(), 'saves-'));
        jest.mocked(logger.error).mockClear();
        expect(writeTogether(saves('before'))).toBe(true);
    });
    afterEach(() => {
        works();
        rmSync(mockDisk.folder, { recursive: true, force: true });
    });

    it('are all there, by whatever case of the name, and nothing beside them', () => {
        expect(say()).toEqual(['before']);
        expect(readSave('PLAYER_3')).toBe('Player_3 before');
        expect([saveExists('player_3'), saveExists('nobody'), readSave('nobody')]).toEqual([true, false, null]);
        expect(readdirSync(mockDisk.folder).sort()).toEqual([...PLAYERS.map(name => `${name.toLowerCase()}.json`), 'world']);
        expect(readdirSync(join(mockDisk.folder, 'world'))).toEqual([]);
    });

    it.each(Array.from({ length: CHANGES + 1 }, (_, left) => left))(
        'are all of the one round or all of the other, if the server is killed after %d changes',
        left => {
            mockDisk.left = left;
            writeTogether(saves('after'));
            works();
            // Decided by the small file in its place
            const round = left < PLAYERS.length + 2 ? 'before' : 'after';
            // Whoever reads first, and before anything was tidied
            expect(say()).toEqual([round]);
            tidySaves();
            expect(say()).toEqual([round]);
            expect(lyingAbout()).toEqual([]);
            // And it goes on from there, a save left from before never taken for a later one
            expect(writeTogether(saves('later'))).toBe(true);
            expect(say()).toEqual(['later']);
        },
    );

    it.each(Array.from({ length: CHANGES + 3 }, (_, fails) => fails))(
        'are all of the one round or all of the other, if change %d fails',
        fails => {
            mockDisk.fails = fails;
            const written = writeTogether(saves('after'));
            expect(say()).toEqual([written ? 'after' : 'before']);
            expect(written).toBe(fails >= PLAYERS.length + 2);
            works();
            expect(say()).toEqual([written ? 'after' : 'before']);
            expect(writeTogether(saves('later'))).toBe(true);
            expect(say()).toEqual(['later']);
            tidySaves();
            expect(lyingAbout()).toEqual([]);
        },
    );

    it('leave one whose own file cannot be replaced beside it, where it counts, and the others go on', () => {
        mockDisk.never = 'player_4.json';
        expect(writeTogether(saves('after'))).toBe(true);
        expect(say()).toEqual(['after']);
        // Alone they are not saved over it: the older one would take the newer one's place later
        expect(writeSave('Player_4', 'Player_4 alone')).toBe(false);
        expect(writeTogether(saves('later', PLAYERS.slice(0, 4)))).toBe(true);
        expect([say(PLAYERS.slice(0, 4)), say(PLAYERS.slice(4))]).toEqual([['later'], ['after']]);
        expect(writeTogether(saves('last'))).toBe(true);
        tidySaves();
        expect(say()).toEqual(['last']);
        works();
        finishSaves();
        expect(readFileSync(join(mockDisk.folder, 'player_4.json'), 'utf8')).toBe('Player_4 last');
        expect(writeSave('Player_4', 'Player_4 alone')).toBe(true);
        expect(readSave('Player_4')).toBe('Player_4 alone');
        tidySaves();
        expect(lyingAbout()).toEqual([]);
    });

    it.each([0, 1])('one written alone keeps the old one, if change %d fails', fails => {
        mockDisk.fails = fails;
        expect(writeSave('Player_2', 'Player_2 alone')).toBe(false);
        expect(readSave('Player_2')).toBe('Player_2 before');
    });

    it('are still written and read where the small file was spoiled', () => {
        const small = join(mockDisk.folder, 'world', 'saves-together.json');
        jest.requireActual('fs').writeFileSync(small, '[{ "round"');
        expect(say()).toEqual(['before']);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('cannot be read, and is put aside'));
        expect(writeTogether(saves('after'))).toBe(true);
        expect(say()).toEqual(['after']);
    });
});
