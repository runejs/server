import { readFileSync } from 'fs';
import { join } from 'path';

interface Spawn {
    npc: string;
    spawn_x: number;
    spawn_y: number;
    movement_radius: number;
}

const DUNGEON = join('data', 'config', 'npc-spawns', 'imported', 'm39_158.json');

describe('the world under Waterbirth Island', () => {
    const spawns: Spawn[] = JSON.parse(readFileSync(DUNGEON, 'utf8'));

    it('has each door-support on the tile of its door, where it stays', () => {
        const supports = spawns.filter(({ npc }) => npc.startsWith('rs:door_support'));
        expect(supports.map(({ npc, spawn_x, spawn_y, movement_radius }) => [npc, spawn_x, spawn_y, movement_radius]).sort()).toEqual([
            ['rs:door_support', 2545, 10141, 0],
            ['rs:door_support:2443', 2543, 10143, 0],
            ['rs:door_support:2446', 2545, 10145, 0],
        ]);
    });

    it('has eggs that lie still', () => {
        expect(spawns.filter(({ npc }) => npc === 'rs:egg').map(({ movement_radius }) => movement_radius)).toEqual([0, 0]);
    });
});
