import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { combatStateOf, hitpointsOf, isWhole, maxHitpointsOf, setHitpoints } from './combat-state';
import { standDown, turnOn } from './turn-on';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: (key: string) => (key === 'rs:strange_plant:408' ? { combat: { type: 'melee' }, skills: { hitpoints: 200 } } : {}),
}));

describe('one who came into the world as no fighter and turns on a player', () => {
    const player = createCombatActor('player').actor as unknown as Player;

    it('is hurt as much as it is struck for: what full is does not go down with its hitpoints', () => {
        const plant = createCombatActor('npc', 'rs:strange_plant:408').actor as unknown as Npc;
        setHitpoints(plant, 200);
        expect(combatStateOf(plant).maxHitpoints).toBeNull();

        expect(turnOn(plant, player)).toBe(true);
        setHitpoints(plant, 50);

        expect([hitpointsOf(plant), maxHitpointsOf(plant), isWhole(plant)]).toEqual([50, 200, false]);
    });

    it('has the same the next time, once it was left alone', () => {
        const plant = createCombatActor('npc', 'rs:strange_plant:408').actor as unknown as Npc;
        setHitpoints(plant, 200);
        turnOn(plant, player);
        setHitpoints(plant, 50);

        standDown(plant, player);
        expect(hitpointsOf(plant)).toBe(200);
        turnOn(plant, player);

        expect(maxHitpointsOf(plant)).toBe(200);
    });

    it('leaves alone what is on record of a fighter', () => {
        const plant = createCombatActor('npc', 'rs:strange_plant:408').actor as unknown as Npc;
        combatStateOf(plant).maxHitpoints = 240;

        turnOn(plant, player);

        expect(maxHitpointsOf(plant)).toBe(240);
    });
});
