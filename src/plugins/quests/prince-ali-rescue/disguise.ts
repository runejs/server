import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { pasteIngredients } from './recipes';
import { BLONDE_WIG, PASTE, Stage, stageBetween } from './stages';

/**
 * The disguise's own pieces: Aggie's skin paste (2004scape's aggie.rs2, offered first in her menu while the prince is
 * being rescued) and the wig dyed blonde (quest_prince.rs2).
 */

const mixPaste = (player: Player): void => {
    const ingredients = pasteIngredients(player.inventory);
    if (!ingredients) {
        return;
    }
    for (const ingredient of ingredients) {
        takeItems(player, gameId(ingredient), 1);
    }
    player.giveItem(PASTE);
};

const askAboutPaste = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Could you think of a way to make skin paste?`],
    ...(pasteIngredients(player.inventory)
        ? [
              aggie => [Mood.happy, `Yes I can, I see you already have the ingredients. Would you like me to mix some for you now?`],
              options => [
                  `Yes please. Mix me some skin paste.`,
                  [
                      player => [Mood.happy, `Yes please. Mix me some skin paste.`],
                      aggie => [Mood.happy, `That should be simple. Hand the things to Aggie then.`],
                      // Taken and made at once, so a player who walks off mid-spell keeps what they brought
                      execute(() => mixPaste(player)),
                      text =>
                          `You hand the ash, flour, water and redberries to Aggie. Aggie tips the ingredients into a cauldron and mutters some words.`,
                      aggie => [Mood.confused, `Tourniquet, Fenderbaum, Tottenham, Marshmallow, Marblearch.`],
                      text => `Aggie hands you the skin paste.`,
                      aggie => [Mood.happy, `There you go dearie, your skin potion. That will make you look good at the Varrock dances.`],
                  ],
                  `No thank you, I don't need any skin paste right now.`,
                  [
                      player => [Mood.neutral, `No thank you, I don't need any skin paste right now.`],
                      aggie => [Mood.neutral, `Okay dearie, that's always your choice.`],
                  ],
              ],
          ]
        : [
              aggie => [
                  Mood.happy,
                  `Why, it's one of my most popular potions. The women here, they like to have smooth looking skin. And I must admit, some of the men buy it as well.`,
              ],
              aggie => [Mood.happy, `I can make it for you, just get me what's needed.`],
              player => [Mood.quiz, `What do you need to make it?`],
              aggie => [
                  Mood.neutral,
                  `Well dearie, you need a base for the paste. That's a mix of ash, flour and water. Then you need redberries to colour it as you want. Bring me those four items and I will make you some.`,
              ],
          ]),
];

/**
 * Aggie's skin-paste option, for the head of her menu (an option and what follows it), while the player is between
 * Osman's instructions and the prince's escape; nothing otherwise. Her lines are spoken as `aggie`.
 */
export const skinPasteOption = (player: Player): (string | DialogueTree)[] =>
    stageBetween(player, Stage.spokenOsman, Stage.saved) ? [`Could you think of a way to make skin paste?`, askAboutPaste(player)] : [];

/** Yellow dye on the plain wig, or the wig on the dye. */
export const dyeWig: itemOnItemActionHandler = ({ player, usedSlot, usedWithSlot }) => {
    player.removeItem(usedSlot);
    player.removeItem(usedWithSlot);
    player.giveItem(BLONDE_WIG);
    player.sendMessage('You dye the wig blonde.');
};
