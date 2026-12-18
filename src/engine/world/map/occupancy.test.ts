import { translateNpcServerConfig } from '@engine/config/npc-config';
import { BLOCKS_PLAYERS, OCCUPIED_BY_ACTOR, Occupancy } from './occupancy';

describe('what stands on tiles', () => {
    it('marks every tile of a footprint, and only those', () => {
        const occupancy = new Occupancy();
        occupancy.mark(3200, 3200, 0, 2, OCCUPIED_BY_ACTOR);
        expect([occupancy.flags(3200, 3200, 0), occupancy.flags(3201, 3201, 0)]).toEqual([OCCUPIED_BY_ACTOR, OCCUPIED_BY_ACTOR]);
        expect([occupancy.flags(3202, 3200, 0), occupancy.flags(3200, 3200, 1)]).toEqual([0, 0]);
    });

    it('keeps the flags of an NPC that blocks everyone apart', () => {
        const occupancy = new Occupancy();
        occupancy.mark(3200, 3200, 0, 1, OCCUPIED_BY_ACTOR | BLOCKS_PLAYERS);
        occupancy.clear(3200, 3200, 0, 1, OCCUPIED_BY_ACTOR);
        expect(occupancy.flags(3200, 3200, 0)).toBe(BLOCKS_PLAYERS);
    });

    it('clears a tile as its occupant leaves even when another still stands there, which is how NPCs stack', () => {
        const occupancy = new Occupancy();
        occupancy.mark(3200, 3200, 0, 1, OCCUPIED_BY_ACTOR);
        occupancy.mark(3200, 3200, 0, 1, OCCUPIED_BY_ACTOR);
        occupancy.clear(3200, 3200, 0, 1, OCCUPIED_BY_ACTOR);
        expect(occupancy.flags(3200, 3200, 0)).toBe(0);
    });

    it("reads an NPC's block_walk from its config", () => {
        expect(translateNpcServerConfig('gwd:general_graardor', { block_walk: 'none', metadata: {} }).blockWalk).toBe('none');
        expect(translateNpcServerConfig('rs:goblin', { metadata: {} }).blockWalk).toBeUndefined();
    });
});
