import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { drink } from './drinking.plugin';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: jest.fn(),
    gameId: jest.fn(),
    widgets: { inventory: { widgetId: 149, containerId: 0 } },
}));

const SUPER_ATTACK_4 = 2436;

describe('a dose of a potion, drunk by a click', () => {
    it('says how many are left two ticks after the tick it is drunk in', async () => {
        const player = createCombatActor('player');
        await player.advance(1);
        Object.assign(player.actor, { inventory: { items: [{ itemId: SUPER_ATTACK_4, amount: 1 }], set: jest.fn() } });

        await drink({ player: player.actor, itemId: SUPER_ATTACK_4, itemSlot: 0 } as unknown as ItemInteractionAction);
        expect(player.actor.sendMessage).toHaveBeenLastCalledWith('You drink some of your super attack potion.');
        // The click's own tick, and the one after
        await player.advance(2);
        expect(player.actor.sendMessage).toHaveBeenCalledTimes(1);
        await player.advance(1);
        expect(player.actor.sendMessage).toHaveBeenLastCalledWith('You have 3 doses of potion left.');
    });
});
