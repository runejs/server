import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import * as eating from '../../../../data/config/eating.json';
import { type Eating, action, tell } from './eating.plugin';

jest.mock('@engine/config/config-handler', () => ({ findItem: () => null, widgets: { inventory: 149 } }));

const BREAD = 2309;

const bread = {
    gameId: BREAD,
    name: 'Bread',
    consumable: true,
    metadata: { consume_effects: { clock: 'food' } },
};

describe('eating bread', () => {
    let harness: ReturnType<typeof createPlayerHarness>;
    let items: ({ itemId: number; amount: number } | null)[];

    const eat = (slot: number) =>
        action({ player: harness.player, itemId: BREAD, itemSlot: slot, itemDetails: bread } as unknown as ItemInteractionAction);

    beforeEach(() => {
        harness = createPlayerHarness();
        items = [
            { itemId: BREAD, amount: 1 },
            { itemId: BREAD, amount: 1 },
        ];
        Object.assign(harness.player, {
            metadata: {},
            inventory: { items },
            outgoingPackets: { sendUpdateAllWidgetItems: jest.fn() },
        });
        eat(0);
    });

    it('takes the bread', () => {
        expect(items[0]).toBeNull();
        expect(harness.player.playAnimation).toHaveBeenCalled();
    });

    it('refuses a second bite while the clock runs', async () => {
        await harness.advance(2);
        eat(1);

        expect(items[1]).not.toBeNull();
    });

    it('allows the next bite once the clock has run', async () => {
        await harness.advance(3);
        eat(1);

        expect(items[1]).toBeNull();
    });

    it('pushes a running attack timer back three ticks, and leaves one never set alone', async () => {
        const combat = combatStateOf(harness.player);
        expect(combat.nextAttackTick).toBe(Number.NEGATIVE_INFINITY);
        combat.nextAttackTick = 10;
        await harness.advance(3);
        eat(1);
        expect(combat.nextAttackTick).toBe(13);
    });
});

describe('eating a pie of February 2006', () => {
    it.each([
        ['rs:admiral_pie:0', 'You eat half the Admiral pie.'],
        ['rs:admiral_pie:1', 'You eat the remaining Admiral pie.'],
        ['rs:summer_pie:1', 'You eat the remaining Summer pie.'],
    ])('says one line of %s, and nothing of health (video MSqqe-AI9LE, 10 August 2006)', (key, line) => {
        const { player } = createPlayerHarness();
        const said = jest.fn();
        Object.assign(player, { sendMessage: said });
        tell(player, 'Admiral pie', (eating as unknown as Record<string, Eating>)[key], true);
        expect(said.mock.calls).toEqual([[line]]);
    });
});
