import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { Item, Stage, comesTo, isBetween, stageOf } from './stages';

const LOOKING_FOR = `Hi, I'm looking for a woman from East Ardougne.`;
const IN_CHARGE = `So who's in charge here?`;
const TAKES_BOOK = `Yes, I'll return it for you.`;
const NO_TIME = `No, I don't have time for that.`;

/** Whoever has the book in the bank has it still; one who has none anywhere is asked again, for as long as it is owed. */
const theErrand = (player: Player): DialogueTree =>
    player.inventory.has(Item.book)
        ? [
              jethick => [Mood.neutral, `You were supposed to be returning a book to them for me.`],
              player => [Mood.neutral, `Yes, I've got it here.`],
          ]
        : [
              jethick => [
                  Mood.neutral,
                  `I don't suppose you could run me a little errand while you're over there? I borrowed this book from them. Can you return it?`,
              ],
              options => [
                  TAKES_BOOK,
                  [
                      player => [Mood.happy, TAKES_BOOK],
                      execute(() => giveOrDrop(player, { itemId: gameId(Item.book), amount: 1 })),
                      item => [Item.book, `Jethick gives you a book.`],
                  ],
                  NO_TIME,
                  [player => [Mood.neutral, NO_TIME]],
              ],
          ];

const looksForElena = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hi, I'm looking for a woman from East Ardougne called Elena.`],
    jethick => [
        Mood.confused,
        `East Ardougnian women are easier to find in East Ardougne. Not many would come to West Ardougne to find one. Although the name is familiar, what does she look like?`,
    ],
    ...(player.inventory.has(Item.picture)
        ? [
              item => [Item.picture, `You show Jethick the picture.`],
              execute(() => comesTo(player, Stage.showedPicture)),
              jethick => [
                  Mood.neutral,
                  `She came over here to help to aid plague victims. I think she is staying over with the Rehnison family.`,
              ],
              jethick => [
                  Mood.neutral,
                  `They live in the small timbered building at the far north side of town. I've not seen her in a while, mind.`,
              ],
              leadTo(theErrand),
          ]
        : [
              player => [Mood.confused, `Um... brown hair... in her twenties...`],
              jethick => [
                  Mood.confused,
                  `Hmmm, that doesn't narrow it down a huge amount... I'll need to know more than that, or see a picture?`,
              ],
          ]),
];

const answer = (player: Player): DialogueTree => {
    // Lost City's line for later, and for whoever has not come for Elena
    if (stageOf(player) >= Stage.returnedBook) {
        return [jethick => [Mood.neutral, `Hello. We don't get many newcomers around here.`]];
    }
    const greets = jethick => [Mood.neutral, `Hello, I don't recognise you. We don't get many newcomers around here.`];
    return isBetween(player, Stage.openedPipe, Stage.showedPicture)
        ? [
              greets,
              options => [
                  LOOKING_FOR,
                  [leadTo(looksForElena)],
                  IN_CHARGE,
                  [
                      player => [Mood.quiz, IN_CHARGE],
                      jethick => [
                          Mood.angry,
                          `Well King Tyras has wandered off into the west kingdom. He doesn't care about the mess he's left here. The city warder Bravek is in charge at the moment... He's not much better.`,
                      ],
                  ],
              ],
          ]
        : [greets];
};

export const talkToJethick: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'jethick' }], answer(player));
};
