import type { Npc } from '@engine/world/actor/npc';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * From how far aggressive monsters come for a player (core/hunt.ts, plans/server/review/aggression-radius.md): each kind from its
 * own number of tiles, counted from its south-west tile, and not from one more; only one it sees; only one it may go to; and
 * outside multi-way ground only one of them fights the player.
 */
const HOME = { x: 3222, y: 3218 };
const at = ({ x, y }: { x: number; y: number }) => new Position(x, y, 0);
const seen = (from: Position, to: Position) => hasLineOfSight(from, to, 1, 1);

/** A tile so far off, east or north of home and then the rest of the way round, that home can or cannot be seen from. */
const tileOff = (distance: number, inSight: boolean): Position => {
    for (let x = distance; x >= -distance; x--) {
        for (let y = distance; y >= -distance; y--) {
            const tile = at({ x: HOME.x + x, y: HOME.y + y });
            if (Math.max(Math.abs(x), Math.abs(y)) === distance && seen(tile, at(HOME)) === inSight) {
                return tile;
            }
        }
    }
    throw new Error(`no tile ${distance} off`);
};

describe('an aggressive monster', () => {
    let scene: Scene;
    let time: Lockstep;
    let npcs: Npc[];
    const self = () => scene.world.findPlayer(scene.username)!;
    const comes = (npc: Npc) => combatStateOf(npc).target === self();

    const begin = async (seed: number, kinds: string[], roams = 12): Promise<void> => {
        scene = await Scene.create({ seed });
        scene.placePlayer({ at: { x: HOME.x - 40, y: HOME.y }, skills: { hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        npcs = [];
        for (const kind of kinds) {
            npcs.push((await scene.spawnNpc(kind, HOME, 'SOUTH', { respawn: false })) as Npc);
        }
        ({ time } = await scene.begin());
        for (const npc of npcs) {
            // It may go far from home, and does not stroll while the scene measures
            npc.movementRadius = roams;
            npc.haltRandomMovement();
        }
    };

    afterEach(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:wolf', 1],
        ['rs:banshee', 2],
        ['rs:green_dragon', 3],
        ['rs:bronze_dragon', 3],
        ['rs:wallasalki', 4],
        ['rs:kalphite_soldier', 5],
        ['rs:ice_wolf:1951', 6],
        ['rs:dire_wolf', 8],
    ])(
        '%s comes from %i tiles, and not from one more',
        async (kind, radius) => {
            await begin(931, [kind]);
            const [npc] = npcs;
            self().teleport(tileOff(radius + 1, true));
            await time.advance(10);
            expect(comes(npc)).toBe(false);
            self().teleport(tileOff(radius, true));
            await time.advance(2);
            expect(comes(npc)).toBe(true);
        },
        120_000,
    );

    it('does not notice one behind a wall', async () => {
        await begin(932, ['rs:dire_wolf']);
        self().teleport(tileOff(5, false));
        await time.advance(10);
        expect(comes(npcs[0])).toBe(false);
        self().teleport(tileOff(5, true));
        await time.advance(2);
        expect(comes(npcs[0])).toBe(true);
    }, 120_000);

    it('does not stir for one it sees further off than it may go', async () => {
        await begin(933, ['rs:dire_wolf'], 0);
        const [npc] = npcs;
        const interact = jest.spyOn(npc, 'interact');
        self().teleport(tileOff(6, true));
        await time.advance(10);
        expect(interact).not.toHaveBeenCalled();
        // Two tiles is as far as it goes, and it reaches one further
        self().teleport(tileOff(2, true));
        await time.advance(2);
        expect(comes(npc)).toBe(true);
    }, 120_000);

    it('fights alone outside multi-way ground, though others of its kind come too', async () => {
        await begin(934, ['rs:dire_wolf', 'rs:dire_wolf', 'rs:dire_wolf']);
        const spot = tileOff(7, true);
        expect(inMultiwayArea(spot)).toBe(false);
        self().teleport(spot);
        self().skills.setLevel('hitpoints', 2000);
        const fought = new Set<Npc>();
        for (let tick = 0; tick < 30; tick++) {
            await time.advance(1);
            npcs.filter(npc => combatStateOf(self()).attackers.has(npc)).forEach(npc => fought.add(npc));
        }
        expect(fought.size).toBe(1);
    }, 120_000);
});
