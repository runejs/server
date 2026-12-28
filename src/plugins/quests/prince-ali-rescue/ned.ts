import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeExactly, takeItems } from '@plugins/travel/fare';
import { ROPE_PRICE, ROPE_WOOL, WIG_WOOL, canMakeRope, canMakeWig } from './recipes';
import { BALL_OF_WOOL, PLAIN_WIG, ROPE, Stage, stageBetween } from './stages';

/**
 * Ned, the old sailor in Draynor Village: 2004scape's ned.rs2, his rope for anyone and, while the prince is being
 * rescued, a wig of wool. His Dragon Slayer lines are that quest's, and his answer to a clue scroll the treasure
 * trails'.
 */

type Label =
    | 'start'
    | 'otherThings'
    | 'rope'
    | 'sellRope'
    | 'decline'
    | 'getWool'
    | 'morePay'
    | 'haveWool'
    | 'sweater'
    | 'arrowHoles'
    | 'wig'
    | 'makeWig'
    | 'comeBack';

/**
 * UNVERIFIED (CQ-95): five things in his talk are Lost City 377's, of May 2006, where a film of 29 November 2007 (aCLYSayRErw, 3:18 to 3:27)
 * has others: "Why, hello there, lad. Me friends call me Ned."; "No thanks Ned, I don't need any."; "How about some sort of a wig?"; four more
 * boxes on making rope from wool; and the wool's choice in the middle of the rope's menu. Dragon Slayer, in which he has a part, was rebuilt
 * before it. A film of him from 2006 or early 2007 would settle it.
 */
const parts = (player: Player) => ({
    start: (goTo: GoTo<Label>): DialogueTree => [
        ned => [
            Mood.neutral,
            // UNVERIFIED (CQ-95): both games' words and a film's of 29 November 2007 (aCLYSayRErw, 3:18), so of August 2007 at the latest; Lost City 377
            // has "Why hello there, me friends call me Ned."
            `Why, hello there, ${player.appearance.gender === 0 ? 'lad' : 'lass'}. Me friends call me Ned. I was a man of the sea, but it's past me now. Could I be making or selling you some rope?`,
        ],
        options => [
            ...(stageBetween(player, Stage.spokenOsman, Stage.saved)
                ? [`Ned, could you make other things from wool?`, [goTo('otherThings')]]
                : []),
            `Yes, I would like some rope.`,
            [goTo('rope')],
            `No thanks, Ned. I don't need any.`,
            [goTo('decline')],
        ],
    ],
    otherThings: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Ned, could you make other things from wool?`],
        ned => [Mood.happy, `I am sure I can. What are you thinking of?`],
        options => [
            `Could you knit me a sweater?`,
            [goTo('sweater')],
            `How about some sort of wig?`,
            [goTo('wig')],
            `Could you repair the arrow holes in the back of my shirt?`,
            [goTo('arrowHoles')],
        ],
    ],
    rope: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `Yes, I would like some rope.`],
        ned => [
            Mood.happy,
            `Well, I can sell you some rope for 15 coins. Or I can be making you some if you gets me 4 balls of wool. I strands them together I does, makes em strong.`,
        ],
        options => [
            `Okay, please sell me some rope.`,
            [goTo('sellRope')],
            `That's a little more than I want to pay.`,
            [goTo('morePay')],
            ...(canMakeRope(player.inventory)
                ? [`I have some balls of wool. Could you make me some rope?`, [goTo('haveWool')]]
                : [`I will go and get some wool.`, [goTo('getWool')]]),
        ],
    ],
    sellRope: (): DialogueTree =>
        coinsHeld(player) < ROPE_PRICE
            ? [text => `You don't have enough coins to buy any rope!`]
            : [
                  player => [Mood.neutral, `Okay, please sell me some rope.`],
                  ned => [Mood.happy, `There you go, finest rope in RuneScape.`],
                  execute(() => {
                      payCoins(player, ROPE_PRICE);
                      giveOrDrop(player, { itemId: gameId(ROPE), amount: 1 });
                  }),
                  text => `You hand Ned 15 coins. Ned gives you a coil of rope.`,
              ],
    decline: (): DialogueTree => [
        player => [Mood.neutral, `No thanks, Ned. I don't need any.`],
        ned => [Mood.neutral, `Well, old Neddy is always here if you do. Tell your friends. I can always be using the business.`],
    ],
    getWool: (): DialogueTree => [
        player => [Mood.neutral, `I will go and get some wool.`],
        ned => [Mood.neutral, `Aye, you do that. Remember, it takes 4 balls of wool to make strong rope.`],
    ],
    morePay: (): DialogueTree => [
        player => [Mood.neutral, `That's a little more than I want to pay.`],
        ned => [Mood.bored, `Well, if you ever need rope that's the price. Sorry. An old sailor needs money for a little drop o' rum.`],
    ],
    haveWool: (): DialogueTree => [
        player => [Mood.neutral, `I have some balls of wool. Could you make me some rope?`],
        ned => [Mood.happy, `Sure I can.`],
        execute(() => {
            if (takeItems(player, gameId(BALL_OF_WOOL), ROPE_WOOL) === ROPE_WOOL) {
                player.giveItem(ROPE);
            }
        }),
        text => `You hand over 4 balls of wool. Ned gives you a coil of rope.`,
    ],
    sweater: (): DialogueTree => [
        player => [Mood.neutral, `Could you knit me a sweater?`],
        ned => [
            Mood.angry,
            `Do I look like a member of a sewing circle? Be off wi' you. I have fought monsters that would turn your hair blue.`,
        ],
        ned => [Mood.angry, `I don't need to be laughed at just 'cos I am getting a bit old.`],
    ],
    arrowHoles: (): DialogueTree => [
        player => [Mood.quiz, `Could you repair the arrow holes in the back of my shirt?`],
        ned => [Mood.neutral, `Ah yes, it's a tough world these days. There's a few brave enough to attack from 10 metres away.`],
        text => `Ned pulls out a needle and attacks your shirt.`,
        ned => [Mood.happy, `There you go, good as new.`],
        player => [Mood.neutral, `Thanks Ned. Maybe next time they will attack me face to face.`],
    ],
    wig: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `How about some sort of wig?`],
        ned => [
            Mood.happy,
            `Well... That's an interesting thought. Yes, I think I could do something. Give me 3 balls of wool and I might be able to do it.`,
        ],
        ...(canMakeWig(player.inventory)
            ? [
                  options => [
                      `I have that now. Please, make me a wig.`,
                      [goTo('makeWig')],
                      `I will come back when I need you to make me one.`,
                      [goTo('comeBack')],
                  ],
              ]
            : [player => [Mood.happy, `Great, I will get some. I think a wig would be useful.`]]),
    ],
    makeWig: (): DialogueTree => [
        player => [Mood.neutral, `I have that now. Please, make me a wig.`],
        ned => [Mood.neutral, `Okay, I will have a go.`],
        text => `You hand Ned 3 balls of wool. Ned works with the wool.\nHis hands move with a speed you couldn't imagine.`,
        ...(canMakeWig(player.inventory)
            ? [
                  execute(() => {
                      takeExactly(player, [BALL_OF_WOOL, WIG_WOOL]);
                      player.giveItem(PLAIN_WIG);
                  }),
                  ned => [Mood.happy, `Here you go, how's that for a quick effort?\nNot bad I think!`],
                  text => `Ned gives you a pretty good wig.`,
                  player => [Mood.neutral, `Thanks Ned, there's more to you than meets the eye.`],
              ]
            : []),
    ],
    comeBack: (): DialogueTree => [player => [Mood.neutral, `I will come back when I need you to make me one.`]],
});

export const talkToNed: npcInteractionActionHandler = async ({ player, npc }) => {
    await converse([player, { npc, key: 'ned' }], parts(player), 'start');
};

/** The choices of Ned's greeting that another quest's greeting for him may hand over to. */
export type NedChoice = 'otherThings' | 'rope' | 'decline';

/**
 * Ned's own talk from one of his greeting's choices: Dragon Slayer's greeting for him carries the Crandor question
 * first, and when the player picks one of Ned's own choices instead, it goes on here without greeting them again.
 */
export const continueWithNed = async (player: Player, npc: Npc, from: NedChoice): Promise<void> => {
    await converse([player, { npc, key: 'ned' }], parts(player), from);
};
