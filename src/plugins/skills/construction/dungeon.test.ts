import { readFileSync } from 'fs';
import { join } from 'path';
import type { NpcServerConfig } from '@engine/config/npc-config';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import * as slayer from '../../../../data/config/slayer-tasks.json';
import doorsPlugin from './dungeon-doors.plugin';
import { type Piece, piecesOf, rooms } from './rooms';
import { AVOIDED_OF_256, TRAPS } from './traps';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));

const NPCS = join(__dirname, '../../../../data/config/npcs/imported/3500-3999.json');
const configs: Record<string, NpcServerConfig> = JSON.parse(readFileSync(NPCS, 'utf8'));

describe("a house's dungeon", () => {
    const guards = piecesOf('corridor', 'guard');
    const guardians = piecesOf('treasure_room', 'monster');
    const rocnar = piecesOf('oubliette', 'floor').filter(({ npc }) => npc);
    const monsters = [...guards, ...guardians, ...rocnar];

    it("has the monsters of Jagex's lists, each a thing and somebody", () => {
        expect([guards, guardians, rocnar].map(({ length }) => length)).toEqual([7, 5, 1]);
    });

    it.each(monsters)('$key fights whoever comes, for nothing: no experience, no loot, no Slayer task', ({ npc }) => {
        const { combat, drop_table, skills, killable, extends: kind } = configs[npc!];
        expect([combat?.aggressive, combat?.hunts_any_level, combat?.experience_share]).toEqual([true, true, 0]);
        expect(drop_table ?? []).toEqual([]);
        // The steel dragon has the rest from its kind, whose bones it must not have
        expect(killable && skills ? 'its own' : [kind, drop_table]).toEqual(kind ? ['rs:steel_dragon_base', []] : 'its own');
        expect(JSON.stringify(slayer)).not.toContain(`"${npc}"`);
    });

    it('has them back when they are killed, the last sooner than the first', () => {
        const back = (pieces: Piece[]): (number | undefined)[] => [...new Set(pieces.map(({ npc }) => configs[npc!].respawn_time))];
        expect([guards, rocnar, guardians].map(back)).toEqual([[31], [31], [101]]);
    });

    it('has them sound as they are recorded in a house, where that is not as their wild kin do', () => {
        const attack = (key: string): unknown => configs[monsters.find(piece => piece.key === key)!.npc!].combat?.sounds?.attack;
        expect(['skeleton_guard', 'hobgoblin_guard', 'demon'].map(attack)).toEqual([775, 468, 397]);
    });

    it('has them hired for coins alone', () => {
        const paid = [...rooms.values()].flatMap(({ spots }) => spots.flatMap(({ way, pieces }) => pieces.map(piece => ({ way, piece }))));
        for (const { way, piece } of paid.filter(({ piece: { npc } }) => npc)) {
            expect(way).toBe('summon');
            expect(Object.keys(piece.materials)).toEqual(['rs:coins']);
        }
    });

    it('has a lock on every door and cage, with a way through it by hand and by force', () => {
        const hooked = (option: string): number[] =>
            doorsPlugin.hooks.filter(({ options }) => options === option).flatMap(({ objectIds }) => objectIds.map(Number));
        const doors = [
            ...piecesOf('corridor', 'door_1').flatMap(({ objects }) => objects),
            ...piecesOf('oubliette', 'prison').map(({ objects: [, door] }) => door),
        ];
        expect(['open', 'pick-lock', 'force'].map(hooked)).toEqual([doors, doors, doors]);
    });

    it('has a trap avoided by an eighth of those at level 1, and by five in six at 99', () => {
        const odds = [1, 50, 99].map(level => Math.round((statRandomOdds(level, ...AVOIDED_OF_256) / 256) * 100));
        expect(odds).toEqual([12, 47, 82]);
        expect(Object.keys(TRAPS)).toEqual(piecesOf('corridor', 'trap_1').map(({ key }) => key));
    });
});
