// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { Filestore } from '@runejs/filestore';
import * as registry from '../../../../data/config/npc-registry.json';
import * as m42_69 from '../../../../data/config/npc-spawns/imported/m42_69.json';
import * as m42_70 from '../../../../data/config/npc-spawns/imported/m42_70.json';
import * as m43_70 from '../../../../data/config/npc-spawns/imported/m43_70.json';
import * as m43_71 from '../../../../data/config/npc-spawns/imported/m43_71.json';
import { RAILS } from './carts';
import { SLEEPERS, SLEEPERS_LEVELS } from './sleepers';

type Spawn = { npc: string; spawn_x: number; spawn_y: number };
const spawns = [m43_70, m43_71, m42_69, m42_70]
    .flatMap(map => Object.values(map as unknown as Record<string, Spawn>))
    .filter(each => each?.npc);

describe('what gets up, and what runs, in the mine', () => {
    const npcs = new Filestore('cache', { xteas: {} }).configStore.npcStore;
    const idOf = (key: string): number => (registry.ids as Record<string, number>)[key];

    it('has the level of each as the 435 cache has it', () => {
        for (const { awake, level } of Object.values(SLEEPERS)) {
            expect({ awake, level: npcs.getNpc(idOf(awake))?.combatLevel }).toEqual({ awake, level });
        }
    });

    it('watches over every one that lies about', () => {
        const all = spawns.filter(({ npc }) => npc in SLEEPERS);
        expect(all.length).toBeGreaterThan(40);
        const seen = ({ spawn_x: x, spawn_y: y }: Spawn) =>
            SLEEPERS_LEVELS.some(area => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h);
        expect(all.filter(spawn => !seen(spawn))).toEqual([]);
    });

    it('has the four carts stand on their rails', () => {
        for (const [key, [[fromX, fromY], [toX, toY]]] of Object.entries(RAILS)) {
            const [{ spawn_x: x, spawn_y: y }] = spawns.filter(({ npc }) => npc === key);
            expect({ key, on: x >= fromX && x <= toX && y >= fromY && y <= toY }).toEqual({ key, on: true });
        }
    });
});
