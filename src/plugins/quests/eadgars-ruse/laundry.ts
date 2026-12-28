import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { wantsClothes } from './sanfew';
import { Item } from './stages';

/** What Tegid says of his washing to whom Eadgar sends for dirty clothes: eadgar_druid_washing.rs2. His own file has the rest of him. */

const givesRobe = (player: Player): void => {
    if (wantsClothes(player)) {
        giveOrDrop(player, { itemId: gameId(Item.robe), amount: 1 });
    }
};

export const asksForRobe = (player: Player): DialogueTree =>
    wantsClothes(player)
        ? [
              player => [
                  Mood.quiz,
                  `You wouldn't be able to spare any of those dirty robes by any chance? It's a matter of the utmost importance.`,
              ],
              tegid => [Mood.angry, `What? No! These are my robes!`],
              options => [
                  `Fine.`,
                  [player => [Mood.neutral, `Fine.`]],
                  `Sanfew won't be happy...`,
                  [
                      player => [
                          Mood.neutral,
                          `I'm sure Sanfew won't be happy when I tell him it's your fault he can't perform the purification ritual.`,
                      ],
                      execute(() => givesRobe(player)),
                      tegid => [Mood.happy, `What? Oh well, if it's a matter of that much importance, I suppose you can borrow one...`],
                  ],
                  `You'll give me those robes right now...`,
                  [
                      player => [Mood.angry, `You'll give me those robes right now...or I'm going to cut down trees until you do.`],
                      tegid => [Mood.scared, `You wouldn't dare!`],
                      player => [Mood.quiz, `Of course I would. They're just trees.`],
                      execute(() => givesRobe(player)),
                      tegid => [Mood.scared, `You monster! Take the robes and leave this place!`],
                  ],
              ],
          ]
        : [];

/** Recorded (OSRS 3249 t528). The soap on top of it is Mourning's End's. */
export const searchesBasket: objectInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [text => `You search the laundry basket... It's full of dirty robes.`]);
};
