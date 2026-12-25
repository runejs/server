import type { Actor } from '@engine/world/actor/actor';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { meleeApproachTiles, tilesOffTheTarget, withinMeleeReach } from './reach';

jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: jest.fn(() => true) }));
jest.mock('@engine/world/map/standing', () => ({ canStandAt: jest.fn(() => true) }));

const actor = (x: number, y: number, overrides: Partial<Actor> & { key?: string } = {}) => {
    const canMoveTo = jest.fn((_from: Position, _to: Position) => true);
    const built = {
        type: 'npc',
        key: 'rs:goblin',
        position: new Position(x, y, 0),
        pathfinding: { canMoveTo },
        ...overrides,
        // A giant stands on two tiles square, a goblin and a player on one
        size: overrides.key === 'rs:giant' ? 2 : 1,
    } as unknown as Actor;
    return { actor: built, canMoveTo };
};

describe('melee reach against a goblin', () => {
    const goblin = actor(3200, 3200).actor;

    it('should count the four tiles beside it', () => {
        expect(withinMeleeReach(actor(3199, 3200).actor, goblin)).toBe(true);
        expect(withinMeleeReach(actor(3201, 3200).actor, goblin)).toBe(true);
        expect(withinMeleeReach(actor(3200, 3199).actor, goblin)).toBe(true);
        expect(withinMeleeReach(actor(3200, 3201).actor, goblin)).toBe(true);
    });

    it('should not count a diagonal, the goblin’s own tile, or two tiles away', () => {
        expect(withinMeleeReach(actor(3201, 3201).actor, goblin)).toBe(false);
        expect(withinMeleeReach(actor(3200, 3200).actor, goblin)).toBe(false);
        expect(withinMeleeReach(actor(3202, 3200).actor, goblin)).toBe(false);
    });

    it('should not count a tile beside it with a fence between', () => {
        const { actor: attacker, canMoveTo } = actor(3199, 3200);
        canMoveTo.mockReturnValue(false);

        expect(withinMeleeReach(attacker, goblin)).toBe(false);
        expect(canMoveTo).toHaveBeenCalledWith(attacker.position, new Position(3200, 3200, 0));
    });

    it('should count a tile beside one that fills its own, unless a wall stands between', () => {
        jest.mocked(canStandAt).mockReturnValue(false);
        const { actor: attacker, canMoveTo } = actor(3199, 3200);
        canMoveTo.mockImplementation((_from, to) => to.x !== 3200);
        expect(withinMeleeReach(attacker, goblin)).toBe(true);

        canMoveTo.mockReturnValue(false);
        attacker.pathfinding.tileFlags = () => 0x80;
        expect(withinMeleeReach(attacker, goblin)).toBe(false);
        jest.mocked(canStandAt).mockReturnValue(true);
    });

    it('should count a tile beside one when both are filled, as a balance beam fills them, unless a wall stands between', () => {
        jest.mocked(canStandAt).mockReturnValue(false);
        const { actor: attacker, canMoveTo } = actor(3199, 3200);
        canMoveTo.mockReturnValue(false);
        const flagsOf = (x: number, wall: number): void => {
            attacker.pathfinding.tileFlags = tileX => 0x100 | (tileX === x ? wall : 0);
        };
        flagsOf(3200, 0);
        expect(withinMeleeReach(attacker, goblin)).toBe(true);
        // On the goblin's west side, on the attacker's east side, and one behind the goblin, which is in nobody's way
        flagsOf(3200, 0x80);
        expect(withinMeleeReach(attacker, goblin)).toBe(false);
        flagsOf(3199, 0x8);
        expect(withinMeleeReach(attacker, goblin)).toBe(false);
        flagsOf(3200, 0x8);
        expect(withinMeleeReach(attacker, goblin)).toBe(true);
        jest.mocked(canStandAt).mockReturnValue(true);
    });

    it('should not count a tile on another level', () => {
        expect(withinMeleeReach(actor(3199, 3200, { position: new Position(3199, 3200, 1) }).actor, goblin)).toBe(false);
    });
});

describe('melee reach against a two-tile giant at 3200,3200', () => {
    const giant = actor(3200, 3200, { key: 'rs:giant' }).actor;

    it('should count any tile orthogonally beside the footprint', () => {
        expect(withinMeleeReach(actor(3202, 3201).actor, giant)).toBe(true);
        expect(withinMeleeReach(actor(3201, 3199).actor, giant)).toBe(true);
    });

    it('should check the step against the footprint tile beside the attacker', () => {
        const { actor: attacker, canMoveTo } = actor(3202, 3201);

        withinMeleeReach(attacker, giant);

        expect(canMoveTo).toHaveBeenCalledWith(attacker.position, new Position(3201, 3201, 0));
    });

    it('should not count the corner', () => {
        expect(withinMeleeReach(actor(3202, 3202).actor, giant)).toBe(false);
    });

    it('should offer eight approach tiles, nearest first', () => {
        const tiles = meleeApproachTiles(actor(3205, 3201).actor, giant);

        expect(tiles).toHaveLength(8);
        expect(tiles[0]).toEqual(new Position(3202, 3201, 0));
    });

    it('should leave out an approach tile with a fence between it and the giant', () => {
        const { actor: attacker, canMoveTo } = actor(3205, 3201);
        canMoveTo.mockImplementation((from: Position) => from.x !== 3202);

        const tiles = meleeApproachTiles(attacker, giant);

        expect(tiles).toHaveLength(6);
        expect(tiles.some(tile => tile.x === 3202)).toBe(false);
    });
});

describe('a halberd, reaching two tiles', () => {
    const goblin = actor(3200, 3200).actor;

    it('should count a diagonal and two tiles away', () => {
        expect(withinMeleeReach(actor(3201, 3201).actor, goblin, 2)).toBe(true);
        expect(withinMeleeReach(actor(3202, 3200).actor, goblin, 2)).toBe(true);
        expect(withinMeleeReach(actor(3203, 3200).actor, goblin, 2)).toBe(false);
    });

    it('should need a line of sight, as an arrow does', () => {
        (hasLineOfSight as jest.Mock).mockReturnValueOnce(false);
        expect(withinMeleeReach(actor(3202, 3200).actor, goblin, 2)).toBe(false);
    });
});

describe('sight from afar', () => {
    it('goes from a player to what they attack, and from its target to a monster, so that it sees whoever sees it', () => {
        const giant = actor(3200, 3200, { key: 'rs:giant' }).actor;
        const player = actor(3206, 3204, { type: 'player', key: undefined } as Partial<Actor>).actor;
        const sight = jest.mocked(hasLineOfSight);
        sight.mockClear();

        expect([withinMeleeReach(player, giant, 8), withinMeleeReach(giant, player, 8)]).toEqual([true, true]);
        const rays = sight.mock.calls.map(([from, to, fromSize, toSize]) => [from.key, to.key, fromSize, toSize]);
        const shot = [player.position.key, giant.position.key, 1, 2];
        expect(rays).toEqual([shot, shot]);
    });

    it('goes from the target too when a monster attacks another (goblins, guards), so each sees whoever sees it: meant so, as in Lost City', () => {
        const goblin = actor(3200, 3200).actor;
        const guard = actor(3204, 3203, { key: 'rs:guard' }).actor;
        const sight = jest.mocked(hasLineOfSight);
        sight.mockClear();

        withinMeleeReach(goblin, guard, 8);
        withinMeleeReach(guard, goblin, 8);
        expect(sight.mock.calls.map(([from, to]) => [from.key, to.key])).toEqual([
            [guard.position.key, goblin.position.key],
            [goblin.position.key, guard.position.key],
        ]);
    });
});

describe('the tiles to shoot from', () => {
    const goblin = actor(3200, 3200).actor;

    it('are those beside a target the attacker stands on', () => {
        const tiles = tilesOffTheTarget(actor(3200, 3200).actor, goblin).map(({ x, y }) => [x, y]);
        expect(tiles.sort()).toEqual([
            [3199, 3200],
            [3200, 3199],
            [3200, 3201],
            [3201, 3200],
        ]);
    });

    it('are none for whoever stands off it', () => {
        expect(tilesOffTheTarget(actor(3201, 3200).actor, goblin)).toEqual([]);
        expect(tilesOffTheTarget(actor(3205, 3203).actor, goblin)).toEqual([]);
    });
});
