import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import * as slayer from '../../../../data/config/slayer-tasks.json';
import { type Piece, piecesOf, rooms } from './rooms';
import { AVOIDED_OF_256, TRAPS } from './traps';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));

describe("a house's dungeon", () => {
    const guards = piecesOf('corridor', 'guard');
    const guardians = piecesOf('treasure_room', 'monster');
    const rocnar = piecesOf('oubliette', 'floor').filter(({ npc }) => npc);
    const monsters = [...guards, ...guardians, ...rocnar];

    it("has the monsters of Jagex's lists, each a thing and somebody", () => {
        expect([guards, guardians, rocnar].map(({ length }) => length)).toEqual([7, 5, 1]);
    });

    it.each(monsters)('$key fights whoever comes, for nothing: no experience, no loot, no Slayer task', ({ npc }) => {
        const { combat, dropTable, skills, killable } = findNpc(npc!);
        expect([killable, combat?.aggressive, combat?.huntsAnyLevel, combat?.experienceShare]).toEqual([true, true, true, 0]);
        expect(dropTable ?? []).toEqual([]);
        expect(skills?.hitpoints).toBeGreaterThan(1);
        expect(JSON.stringify(slayer)).not.toContain(`"${npc}"`);
    });

    it('has them back when they are killed, the last sooner than the first', () => {
        const back = (pieces: Piece[]): (number | undefined)[] => [...new Set(pieces.map(({ npc }) => findNpc(npc!).respawnTime))];
        expect([guards, rocnar, guardians].map(back)).toEqual([[31], [31], [101]]);
    });

    it('has them hired for coins alone', () => {
        const paid = [...rooms.values()].flatMap(({ spots }) => spots.flatMap(({ way, pieces }) => pieces.map(piece => ({ way, piece }))));
        for (const { way, piece } of paid.filter(({ piece: { npc } }) => npc)) {
            expect(way).toBe('summon');
            expect(Object.keys(piece.materials)).toEqual(['rs:coins']);
        }
        expect(gameId('rs:coins')).toBe(995);
    });

    it('has a trap avoided by an eighth of those at level 1, and by five in six at 99', () => {
        const odds = [1, 50, 99].map(level => Math.round((statRandomOdds(level, ...AVOIDED_OF_256) / 256) * 100));
        expect(odds).toEqual([12, 47, 82]);
        expect(Object.keys(TRAPS)).toEqual(piecesOf('corridor', 'trap_1').map(({ key }) => key));
    });
});
