import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { PASTE_DRY, pasteIngredients, pasteWater } from './recipes';
import { BLONDE_WIG, PASTE, Stage, stageBetween } from './stages';

/**
 * The disguise's own pieces: Aggie's skin paste (2004scape's aggie.rs2, offered first in her menu while the prince is
 * being rescued) and the wig dyed blonde (quest_prince.rs2).
 */

/**
 * The water goes as they are handed over, the rest as she hands over the paste: gfWdQJH2Pmc (15 January 2008), 6:00 to 6:06, and Lost
 * City 377's aggie.rs2.
 */
const handWater = (player: Player): void => {
    const water = pasteWater(player.inventory);
    if (water) {
        takeItems(player, gameId(water), 1);
    }
};
const mixPaste = (player: Player): void => {
    // Dropped meanwhile, there is nothing to have made it of
    if (PASTE_DRY.some(key => player.inventory.amount(key) === 0)) {
        return;
    }
    for (const key of PASTE_DRY) {
        takeItems(player, gameId(key), 1);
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
                      execute(() => handWater(player)),
                      text =>
                          `You hand the ash, flour, water and redberries to Aggie.\nAggie tips the ingredients into a cauldron\nand mutters some words.`,
                      // UNVERIFIED (CW-115): the big A of "MarbleArch", on film (gfWdQJH2Pmc, 6:03); Lost City 377 has none. A film of 2006 would settle it.
                      aggie => [Mood.confused, `Tourniquet, Fenderbaum, Tottenham, Marshmallow, MarbleArch.`],
                      execute(() => mixPaste(player)),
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
