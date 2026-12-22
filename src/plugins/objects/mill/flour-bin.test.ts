import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import flourBin from './flour-bin.plugin';
import { MILL_FLOUR } from './hopper.plugin';

/** What emptying the flour bin says: Lost City 377's windmills.rs2, which lists the lines as OSRS's. */
describe('emptying the flour bin', () => {
    const empty = (inventory: number[], flour: number) => {
        const harness = createPlayerHarness({ inventory });
        harness.player.savedMetadata[MILL_FLOUR] = flour;
        const hook = flourBin.hooks.find(each => each.type === 'object_interaction')!;
        (hook.handler as (action: ObjectInteractionAction) => void)({
            player: harness.player,
            objectConfig: { name: 'Flour bin' },
        } as unknown as ObjectInteractionAction);
        return harness.player;
    };

    it.each([
        [2, 'You fill a pot with flour from the bin.'],
        [1, 'You fill a pot with the last of the flour in the bin.'],
    ])('fills a pot with %i loads in it', (flour, line) => {
        const player = empty([gameId('rs:pot')], flour);
        expect(player.sendMessage).toHaveBeenCalledWith(line);
        expect(player.savedMetadata[MILL_FLOUR]).toBe(flour - 1);
    });

    it('wants an empty pot, and keeps the flour', () => {
        const player = empty([], 1);
        expect(player.sendMessage).toHaveBeenCalledWith('You need an empty pot to hold the flour in.');
        expect(player.savedMetadata[MILL_FLOUR]).toBe(1);
    });
});
