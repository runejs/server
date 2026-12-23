import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { BEER, COINS, KHALI_BREW, Stage, carried, giveOrDrop, stageOf } from './stages';

/**
 * The Khazard barman, west of the prison's west door: 377's khazard_barman.rs2. The Khali brew is on his menu once a
 * guard has said he wants some. He names the price only to a player short of money, as 377 has it: two films of the restored
 * game of 2007 have no line between the order and the drink (nptASzjG_Xk at 2:27, etS0gMlcxx8 at 2:17).
 */

export const BEER_PRICE = 2;
export const KHALI_BREW_PRICE = 5;

/** A drink sold for the coins, or the price asked of a player short of them. */
const sell = (player: Player, drink: string, price: number, asked: string, handed: string): DialogueTree =>
    carried(player, COINS) < price
        ? [barman => [Mood.neutral, asked], player => [Mood.sad, `Oh, I don't have enough money with me.`]]
        : [
              execute(() => {
                  // The coins counted again: the player may have dropped some while the barman spoke
                  if (carried(player, COINS) >= price) {
                      takeItems(player, gameId(COINS), price);
                      giveOrDrop(player, drink);
                  }
              }),
              barman => [Mood.happy, handed],
          ];

const beer = (player: Player): DialogueTree => [
    player => [Mood.happy, `I'll have a beer please.`],
    ...sell(player, BEER, BEER_PRICE, `That'll be two coins please.`, `There you go, that's two gold coins.`),
];

const khaliBrew = (player: Player): DialogueTree => [
    player => [Mood.happy, `I'd like a Khali brew please.`],
    ...sell(
        player,
        KHALI_BREW,
        KHALI_BREW_PRICE,
        `That'll be five gold coins please.`,
        `There you go, that's five gold coins. I suggest lying down before you drink it. That way you have less distance to collapse.`,
    ),
];

const news: DialogueTree = [
    player => [Mood.quiz, `Got any news?`],
    barman => [
        Mood.happy,
        `If you want to see the action around here you should visit the famous Khazard fight arena. I've seen some grand battles in my time. Ogres, goblins, even dragons have fought there.`,
    ],
    barman => [Mood.sad, `Although you have to feel sorry for some of the slaves sent in there.`],
];

export const talkToBarman: npcInteractionActionHandler = async ({ player, npc }) => {
    const menu =
        stageOf(player) >= Stage.spokenDrunkGuard
            ? [`I'll have a beer please.`, beer(player), `I'd like a Khali brew please.`, khaliBrew(player), `Got any news?`, news]
            : [`I'll have a beer please.`, beer(player), `Got any news?`, news];
    await dialogue(
        [player, { npc, key: 'barman' }],
        [
            player => [Mood.neutral, `Hello.`],
            barman => [Mood.happy, `Hi, what can I get you? We have a range of quality brews.`],
            options => menu,
        ],
    );
};
