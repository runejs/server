import type { NpcAttackConfig } from '@engine/config/npc-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from '../_testing';
import { areaTargets } from './npc';

const nearby: Player[] = [];

// A boss four tiles across, as General Graardor is
jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn(() => ({ rendering: { boundary: 4 } })) }));
jest.mock('@engine/world', () => ({
    activeWorld: {
        findNearbyPlayers: ({ x, y, level }: Position, side: number) =>
            nearby.filter(
                ({ position }) =>
                    position.level === level &&
                    [position.x - x, position.y - y].every(off => off >= -Math.floor(side / 2) && off < side - Math.floor(side / 2)),
            ),
    },
}));

describe("an NPC's area attack", () => {
    const boss = () => {
        const built = createCombatActor('npc', 'gwd:general_graardor');
        Object.assign(built.actor, { instance: { instanceId: 'global' }, position: new Position(2868, 5360, 2), size: 4 });
        return built.actor as unknown as Npc;
    };
    const player = (x: number, y: number, level = 2) => {
        const built = createCombatActor('player');
        built.actor.position = new Position(x, y, level);
        return built.actor as unknown as Player;
    };
    const smash = { type: 'ranged', area: 10 } as NpcAttackConfig;

    beforeEach(() => {
        nearby.length = 0;
    });

    it('lands on its target alone without an area', () => {
        const target = player(2867, 5360);
        nearby.push(target, player(2870, 5358));
        expect(areaTargets(boss(), target, { type: 'ranged' } as NpcAttackConfig)).toEqual([target]);
    });

    it('lands on every player within the area of its footprint, on its level, its target first', () => {
        const target = player(2867, 5360);
        // Within 10 of a footprint from 2868 to 2871: 2881 is 10 east of 2871, 2882 is 11
        const inRoom = player(2881, 5362);
        const beyond = player(2882, 5362);
        const below = player(2869, 5361, 1);
        nearby.push(target, inRoom, beyond, below);
        expect(areaTargets(boss(), target, smash)).toEqual([target, inRoom]);
    });

    it('lands on every player in its room, a rectangle on its level, wherever they stand from it', () => {
        const target = player(2867, 5360);
        // Graardor's room: x 2864 to 2877, y 5351 to 5373
        const room = { type: 'ranged', area: { x: 2864, y: 5351, width: 14, height: 23 } } as NpcAttackConfig;
        const farCorner = player(2877, 5373);
        const outsideEast = player(2878, 5360);
        const outsideSouth = player(2870, 5350);
        const below = player(2870, 5360, 1);
        nearby.push(target, farCorner, outsideEast, outsideSouth, below);
        expect(areaTargets(boss(), target, room)).toEqual([target, farCorner]);
    });
});
