import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';
import { isKept, keepWithSaves, readKeptFiles } from './kept-files';
import { ManualTickDriver } from './tick-driver';
import { World } from './world';

const mockWritten: Record<string, string>[] = [];
const mockAlone: string[] = [];
let mockWrites = true;
jest.mock('@engine/world/actor/player/save-files', () => ({
    tidySaves: jest.fn(),
    writeTogether: (saves: Map<string, string>, files: Map<string, string>) =>
        mockWrites && Boolean(mockWritten.push({ ...Object.fromEntries(saves), ...Object.fromEntries(files) })),
    readFileOfWorld: () => null,
}));
jest.mock('@engine/world/actor/player/player-data', () => ({
    playerExists: () => true,
    saveAlone: ({ username }: Player) => Boolean(mockAlone.push(username)),
    saveOf: ({ username, holds }: Player & { holds: string }) => {
        if (holds === 'broken') {
            throw new Error('nobody can write this');
        }
        return `${username} with ${holds}`;
    },
}));
jest.mock('@runejs/common', () => ({
    ...jest.requireActual('@runejs/common'),
    logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

describe("everybody's save", () => {
    let world: World;
    const done: string[] = [];
    const comes = (username: string, holds: string, atLeave?: () => void) => {
        const player = {
            username,
            holds,
            inWorld: true,
            takesLeave: () => {
                done.push(`${username} takes leave`);
                atLeave?.();
                return () => done.push(`${username} goes, ${mockWritten.length} written`);
            },
        };
        world.playerList[world.playerList.findIndex(slot => !slot)] = player as unknown as Player;
        return player;
    };

    beforeEach(() => {
        world = new World(new ManualTickDriver());
        [mockWritten, mockAlone, done].forEach(list => (list.length = 0));
        mockWrites = true;
        jest.mocked(logger.error).mockClear();
    });

    it('is of all who are there, in one writing', () => {
        comes('ann', 'a sword');
        comes('bob', 'nothing');
        expect([...world.saveEverybody()].map(({ username }) => username)).toEqual(['ann', 'bob']);
        expect(mockWritten).toEqual([{ ann: 'ann with a sword', bob: 'bob with nothing' }]);
    });

    it('leaves out, loudly, the one whose save cannot be made, and one who is not in yet', () => {
        comes('ann', 'a sword');
        comes('bob', 'broken');
        comes('cat', 'nothing').inWorld = false;
        comes('dan', 'coins');
        expect([...world.saveEverybody()].map(({ username }) => username)).toEqual(['ann', 'dan']);
        expect(mockWritten).toEqual([{ ann: 'ann with a sword', dan: 'dan with coins' }]);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('THE SAVE OF bob CANNOT BE MADE'));
    });

    it('is nothing to write where nobody is', () => {
        expect(world.saveEverybody().size).toBe(0);
        expect(mockWritten).toEqual([]);
    });

    it("has the world's own files with it, by themselves where nobody is, and says so to who keeps them when it failed", () => {
        let holds = 'a cake';
        keepWithSaves('party-chest.json', { read: () => undefined, write: () => holds });
        readKeptFiles();
        comes('ann', 'a sword');
        world.saveEverybody();
        expect(mockWritten).toEqual([{ ann: 'ann with a sword', 'party-chest.json': 'a cake' }]);
        world.playerList.fill(null!);
        holds = 'nothing';
        mockWrites = false;
        world.saveEverybody();
        expect(isKept('party-chest.json')).toBe(false);
        mockWrites = true;
        world.saveEverybody();
        expect(mockWritten.slice(1)).toEqual([{ 'party-chest.json': 'nothing' }]);
        expect(isKept('party-chest.json')).toBe(true);
    });

    it('is of nobody when it cannot be written', () => {
        comes('ann', 'a sword');
        mockWrites = false;
        expect(world.saveEverybody().size).toBe(0);
    });

    it('is written once as the server stops, after all have taken their leave and what they are given at it, and before anybody goes', () => {
        const ann = comes('ann', 'a sword');
        // What bob leaves behind comes to ann, who has taken leave already
        comes('bob', 'a gift', () => (ann.holds = 'a sword and a gift'));
        world.kickAllPlayers();
        expect(mockWritten).toEqual([{ ann: 'ann with a sword and a gift', bob: 'bob with a gift' }]);
        expect(done).toEqual(['ann takes leave', 'bob takes leave', 'ann goes, 1 written', 'bob goes, 1 written']);
        expect(mockAlone).toEqual([]);
    });

    it('is each their own as the server stops, if it cannot be written: there is no next minute', () => {
        comes('ann', 'a sword');
        comes('bob', 'nothing');
        mockWrites = false;
        world.kickAllPlayers();
        expect(mockAlone).toEqual(['ann', 'bob']);
        expect(done).toHaveLength(4);
    });
});
