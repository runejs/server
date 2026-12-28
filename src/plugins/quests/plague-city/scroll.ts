import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { Item, isDone, notes, notesOf } from './stages';

/** Edmond's magic scroll, by which the Ardougne Teleport is learnt; Lost City's script, whose first box is on a film of 14 March 2013 (lw1AzW2OoT0). */
const FLAMES = { id: 157, height: 124 };

export const knowsArdougneTeleport = (player: Player): boolean => isDone(player) && notesOf(player).readScroll === true;

export const readsScroll: itemInteractionActionHandler = async ({ player, itemSlot }) => {
    player.removeItem(itemSlot);
    // A second one, of somebody who knows the spell already
    if (!isDone(player) || notesOf(player).readScroll) {
        player.playGraphics({ ...FLAMES, delay: 0 });
        player.playSound('rs:sound/fire_lit');
        dealDamage(player, { damage: 0, atOnce: true });
        await dialogue([player], [text => `The scroll bursts into flame.`]);
        return;
    }
    notes(player, { readScroll: true });
    await dialogue(
        [player],
        [
            item => [Item.scroll, `You memorise what is written on the scroll.`],
            text => `You can now cast the Ardougne Teleport spell\nprovided you have the required runes and magic level.`,
        ],
    );
};
