import { createCombatActor } from './_testing';
import { combatStateOf, hitpointsOf } from './combat-state';
import { restartHitpointsRegeneration } from './regeneration';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: (key: string) => ({ skills: { hitpoints: 50, attack: 40 }, combat: key === 'rs:kurask' ? { regenerationTicks: 5 } : {} }),
}));

describe('a hurt NPC', () => {
    const left = async (key: string, ticks: number) => {
        const npc = createCombatActor('npc', key);
        npc.actor.skills.setLevel('attack', 10);
        npc.actor.skills.setLevel('hitpoints', 5);
        combatStateOf(npc.actor).maxHitpoints = 50;
        restartHitpointsRegeneration(npc.actor);
        await npc.advance(ticks);
        return { healed: hitpointsOf(npc.actor) - 5, attack: npc.actor.skills.getLevel('attack') - 10 };
    };

    it('heals a hitpoint and a point of a lowered stat every 100 ticks', async () => {
        expect(await left('rs:goblin', 101)).toEqual({ healed: 1, attack: 1 });
    });

    it('is given nothing back once it has nothing left, or a kill in the tick it heals would come to nothing', async () => {
        const npc = createCombatActor('npc', 'rs:goblin');
        combatStateOf(npc.actor).maxHitpoints = 50;
        restartHitpointsRegeneration(npc.actor);
        await npc.advance(99);
        npc.actor.skills.setLevel('hitpoints', 0);
        await npc.advance(2);
        expect(hitpointsOf(npc.actor)).toBe(0);
    });

    it('heals at its own pace where its config has one, its stats at the common one', async () => {
        expect(await left('rs:kurask', 101)).toEqual({ healed: 20, attack: 1 });
    });
});
