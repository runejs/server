import { flushPromises } from '@engine/world/actor/utils/_testing';
import { createCombatActor } from './_testing';
import { die } from './death';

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
