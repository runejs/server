import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { huntTargets } from '@plugins/combat/core/hunt';
import './mourner-gear.plugin';

const nearby: Player[] = [];

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: jest.fn(() => ({ combat: { type: 'melee' } })),
    modMultiway: new Set(),
}));
jest.mock('@engine/world', () => ({ activeWorld: { findNearbyPlayers: () => nearby } }));
jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: () => true }));

const OUTFIT = ['rs:gas_mask', 'rs:mourner_top', 'rs:mourner_trousers:6067', 'rs:mourner_gloves', 'rs:mourner_boots', 'rs:mourner_cloak'];

/** Whether an NPC beside a player wearing these sets upon them. */
const setsUpon = (npcKey: string, worn: string[]): boolean => {
    const npc = createCombatActor('npc', npcKey).actor;
    npc.position = new Position(3200, 3200, 0);
    Object.assign(npc, { combatLevel: 108, instance: { instanceId: 'global' }, exists: true });
    const player = createCombatActor('player').actor;
    player.position = new Position(3201, 3200, 0);
    Object.assign(player.skills, { getCombatLevel: () => 60 });
    Object.assign(player, { equipment: { items: [null, ...worn.map(key => ({ itemId: gameId(key), amount: 1 }))] } });
    nearby.splice(0, nearby.length, player as unknown as Player);
    return huntTargets(npc as unknown as Npc, 1).length === 1;
};

describe("the Mourners' hideout guards", () => {
    it('leave alone one in the whole outfit, in either pair of trousers', () => {
        expect(setsUpon('rs:mourner:2373', OUTFIT)).toBe(false);
        expect(setsUpon('rs:mourner:2373', [...OUTFIT.filter(key => !key.includes('trousers')), 'rs:mourner_trousers'])).toBe(false);
    });

    it('set upon anyone else', () => {
        expect(setsUpon('rs:mourner:2373', [])).toBe(true);
    });

    it.each(OUTFIT)('set upon one in all of it but the %s', missing => {
        expect(
            setsUpon(
                'rs:mourner:2373',
                OUTFIT.filter(key => key !== missing),
            ),
        ).toBe(true);
    });

    it('are the only ones fooled by it', () => {
        expect(setsUpon('rs:scorpion', OUTFIT)).toBe(true);
    });
});
