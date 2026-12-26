import { createCombatActor } from './_testing';
import { combatStateOf, hitpointsOf } from './combat-state';
import { restartHitpointsRegeneration, startRegeneration } from './regeneration';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: (key: string) => ({ skills: { hitpoints: 50, attack: 40 }, combat: key === 'rs:kurask' ? { regenerationTicks: 5 } : {} }),
}));

describe('a player with a window open', () => {
    it('gets a hitpoint back all the same, a drained skill comes back and a boost wears off, and the window stays', async () => {
        const player = createCombatActor('player');
        const { actor } = player;
        const shut = jest.fn();
        Object.assign(actor, { interfaceState: { hasModalOpen: () => true, widgetOpen: () => true, closeAllSlots: shut } });
        // Of level 1 but for ten hitpoints, as a new player is
        actor.skills.setLevel('hitpoints', 5);
        actor.skills.setLevel('attack', 0);
        actor.skills.setLevel('strength', 4);
        startRegeneration(actor);
        await player.advance(101);
        const { attack, strength } = actor.skills;
        expect([hitpointsOf(actor), attack.level, strength.level]).toEqual([6, 1, 3]);
        expect(shut).not.toHaveBeenCalled();
    });
});

describe('a player at nothing', () => {
    it.each([
        ['who is dying', true],
        ['whose death has not begun yet, as at a login after one cut short', false],
    ])('%s is given no hitpoint back, however long it lasts', async (_, dying) => {
        const player = createCombatActor('player');
        player.actor.skills.setLevel('hitpoints', 0);
        combatStateOf(player.actor).dying = dying;
        startRegeneration(player.actor);
        await player.advance(320);
        expect(hitpointsOf(player.actor)).toBe(0);
    });
});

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
