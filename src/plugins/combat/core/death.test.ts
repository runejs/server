import type { Player } from '@engine/world/actor/player/player';
import { flushPromises } from '@engine/world/actor/utils/_testing';
import { createCombatActor } from './_testing';
import { PLAYER_DEATH_ANIMATION, die } from './death';

const FALL = 4642;
const config: { deathTicks?: number; fallsAfter?: number } = {};
jest.mock('@engine/world', () => ({ activeWorld: { playLocationSound: jest.fn() } }));
jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({ combat: config, combatAnimations: { death: FALL } }) }));

describe('an NPC that dies', () => {
    /** Ticks after the last blow at which it falls and is gone; told at once that it is dying either way. */
    const death = async (combat: typeof config) => {
        Object.assign(config, { deathTicks: undefined, fallsAfter: undefined }, combat);
        const npc = createCombatActor('npc');
        await npc.advance(1);
        void die(npc.actor, null);
        await flushPromises();
        expect(npc.actor.actionPipeline.call).toHaveBeenCalledWith('npc_dying', expect.anything());
        let [falls, gone] = [-1, -1];
        for (let tick = 0; tick < 12 && gone < 0; tick++) {
            falls = falls < 0 && npc.actor.playAnimation.mock.calls.length > 0 ? tick : falls;
            gone = npc.actor.kill.mock.calls.length > 0 ? tick : gone;
            await npc.advance(1);
        }
        expect(npc.actor.playAnimation.mock.calls).toEqual([[FALL]]);
        return { falls, gone };
    };

    it('falls at once', async () => {
        const { falls, gone } = await death({ deathTicks: 3 });
        expect(falls).toBe(0);
        expect(gone).toBeGreaterThan(0);
    });

    it('stands as long as its config says, and lies as long as ever after it', async () => {
        const plain = await death({ deathTicks: 3 });
        // Killed between ticks here, from where a wait counts from the coming tick; in the game it dies in its own turn
        const late = plain.gone - 3;
        expect(await death({ deathTicks: 3, fallsAfter: 1 })).toEqual({ falls: 1 + late, gone: 4 + late });
    });
});

describe('a player who dies', () => {
    const dying = () => {
        const player = createCombatActor('player');
        const deaths = (): unknown[] =>
            (player.actor.actionPipeline.call as jest.Mock).mock.calls
                .filter(([event]) => event === 'player_death')
                .map(([, action]) => action);
        return { ...player, deaths };
    };

    it('stands for three ticks, falls, and is back four ticks later', async () => {
        const { actor, advance, deaths } = dying();
        void die(actor, null);
        await flushPromises();
        let [falls, back] = [-1, -1];
        for (let tick = 0; tick < 12 && back < 0; tick++) {
            falls = falls < 0 && actor.playAnimation.mock.calls.length > 0 ? tick : falls;
            back = deaths().length > 0 ? tick : back;
            await advance(1);
        }
        // Killed between ticks here, from where a wait counts from the coming one
        expect({ falls, back }).toEqual({ falls: 3 + 1, back: 7 + 1 });
        expect(actor.playAnimation.mock.calls).toEqual([[PLAYER_DEATH_ANIMATION]]);
    });

    it('is the kill of who struck the last blow, whoever strikes them as they stand', async () => {
        const [killer, late] = [createCombatActor('player'), createCombatActor('player')];
        const { actor, advance, deaths } = dying();
        void die(actor, killer.actor);
        await advance(2);
        void die(actor, late.actor);
        await advance(8);
        expect(deaths()).toEqual([expect.objectContaining({ killer: killer.actor })]);
    });

    it('can use nothing they carry until it is over', async () => {
        const { actor, advance } = dying();
        const { lock } = actor as unknown as Player;
        void die(actor, null);
        await advance(6);
        expect(lock.has('death')).toBe(true);
        await advance(3);
        expect(lock.has('death')).toBe(false);
    });
});
