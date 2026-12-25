import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import { COINS, Phoenix, carried, gangsOf, setPhoenix } from './stages';

/**
 * Baraek, the fur trader in Varrock's square: 377's baraek.rs2, his whole script, as no other plugin gives him a
 * word. He sells furs, buys them and grey wolf fur, and for 20 coins tells a player Reldo sent where the Phoenix Gang
 * hides.
 */

const FUR = 'rs:bear_fur';
const GREY_WOLF_FUR = 'rs:grey_wolf_fur';
/** His prices: what he asks for a fur, his best price, what he pays for one, and for a grey wolf's. */
export const FUR_PRICE = 20;
const FUR_BEST_PRICE = 18;
const FUR_BUYS_AT = 12;
const GREY_WOLF_FUR_BUYS_AT = 120;
/** His bribe for the hideout. */
export const BRIBE = 20;

const sellFur = (player: Player): DialogueTree => {
    const sold = (price: number) => [
        execute(() => {
            payCoins(player, price);
            giveOrDrop(player, { itemId: gameId(FUR), amount: 1 });
        }),
        item => [FUR, `Baraek sells you a fur.`],
    ];
    return [
        player => [Mood.quiz, `Can you sell me some furs?`],
        baraek => [Mood.neutral, `Yeah, sure. They're 20 gold coins each.`],
        options => [
            `Yeah, Okay, here you go.`,
            coinsHeld(player) >= FUR_PRICE
                ? [player => [Mood.neutral, `Yeah, OK, here you go.`], ...sold(FUR_PRICE)]
                : [
                      player => [Mood.neutral, `Yeah, OK, here you go.`],
                      player => [Mood.sad, `Oh dear, I don't have enough money!`],
                      baraek => [Mood.neutral, `Well, my best price is 18 coins.`],
                      options => [
                          `OK, here you go.`,
                          coinsHeld(player) >= FUR_BEST_PRICE
                              ? [player => [Mood.neutral, `OK, here you go.`], ...sold(FUR_BEST_PRICE)]
                              : [
                                    player => [Mood.neutral, `OK, here you go.`],
                                    player => [Mood.sad, `Oh dear, I don't have that either.`],
                                    baraek => [Mood.sad, `Well, I can't go any cheaper than that mate. I have a family to feed.`],
                                ],
                          `No thanks, I'll leave it.`,
                          [player => [Mood.neutral, `No thanks, I'll leave it.`], baraek => [Mood.neutral, `It's your loss mate.`]],
                      ],
                  ],
            `20 gold coins? That's an outrage!`,
            [
                player => [Mood.angry, `20 gold coins? That's an outrage!`],
                baraek => [Mood.sad, `Well, I can't go any cheaper than that mate. I have a family to feed.`],
            ],
        ],
    ];
};

const quest: DialogueTree = [
    player => [Mood.neutral, `Hello! I am in search of a quest.`],
    baraek => [Mood.neutral, `Sorry kiddo, I'm a fur trader not a damsel in distress.`],
];

/** p_delay(3) while he looks the fur over. */
const LOOKING_AT_FUR = 3;

/** What the talk leaves to be done once its boxes are shut. */
interface Business {
    looksAtFur?: boolean;
    buys?: { fur: string; price: number };
}

/** Takes every one of a kind of fur the player carries at a price each, one a tick (377's while loop and its p_delay(0)). */
const buyAll = async (player: Player, itemKey: string, price: number): Promise<boolean> => {
    let stays = true;
    while (stays && takeItems(player, gameId(itemKey), 1) === 1) {
        giveOrDrop(player, { itemId: gameId(COINS), amount: price });
        stays = await waitsThere(player, 0);
    }
    return stays;
};

const buyFur = (business: Business): DialogueTree => [
    player => [Mood.quiz, `Would you like to buy my fur?`],
    baraek => [Mood.neutral, `Let's have a look at it.`],
    item => [FUR, `You hand Baraek your fur to look at.`],
    execute(() => (business.looksAtFur = true)),
];

const offer = (business: Business): DialogueTree => [
    baraek => [Mood.neutral, `It's not in the best condition. I guess I could give you 12 coins for each one.`],
    options => [
        `OK, here you go.`,
        [player => [Mood.neutral, `Yeah, that'll do.`], execute(() => (business.buys = { fur: FUR, price: FUR_BUYS_AT }))],
        `No thanks, I'll leave it.`,
        [player => [Mood.angry, `I think I'll keep hold of it actually!`], baraek => [Mood.sad, `Oh ok. Didn't want it anyway!`]],
    ],
];

const buyGreyWolfFur = (business: Business): DialogueTree => [
    player => [Mood.quiz, `Would you like to buy my grey wolf fur?`],
    baraek => [Mood.happy, `GREY WOLF FUR??? NOW you're talking!`],
    baraek => [Mood.happy, `Grey wolf fur is something of a desirable item to me.`],
    baraek => [Mood.happy, `I'll take all you have for 120 gold pieces per fur, does that sound fair?`],
    options => [
        `Yep, sounds fine.`,
        [
            player => [Mood.happy, `Yep, sounds fine.`],
            execute(() => (business.buys = { fur: GREY_WOLF_FUR, price: GREY_WOLF_FUR_BUYS_AT })),
        ],
        `No! I almost got my throat torn out by a wolf to get this!`,
        [player => [Mood.angry, `No! I almost got my throat torn out by a wolf to get this!`]],
    ],
];

const phoenixGang = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Can you tell me where I can find the Phoenix Gang?`],
    baraek => [Mood.angry, `Sh sh sh, not so loud! You don't want to get me in trouble!`],
    player => [Mood.quiz, `So DO you know where they are?`],
    baraek => [Mood.neutral, `I may do.`],
    baraek => [Mood.neutral, `But I don't want to get into trouble for revealing their hideout.`],
    baraek => [Mood.neutral, `Of course, if I was, say 20 gold coins richer I may happen to be more inclined to take that sort of risk...`],
    options => [
        `Okay. Have 20 gold coins.`,
        coinsHeld(player) >= BRIBE
            ? [
                  player => [Mood.neutral, `Okay. Have 20 gold coins.`],
                  execute(() => {
                      payCoins(player, BRIBE);
                      setPhoenix(player, Phoenix.spokenBaraek);
                  }),
                  baraek => [
                      Mood.neutral,
                      `Ok, to get to the gang hideout, enter Varrock through the south gate. Then, if you take the first turning east, somewhere along there is an alleyway to the south. The door at the end of there is the entrance to the Phoenix`,
                  ],
                  baraek => [
                      Mood.neutral,
                      `Gang. They're operating there under the name of the VTAM Corporation. Be careful. The Phoenixes ain't the types to be messed about.`,
                  ],
                  player => [Mood.happy, `Thanks!`],
              ]
            : [
                  player => [Mood.neutral, `Okay. Have 20 gold coins.`],
                  player => [Mood.neutral, `Uh....oops. My mistake. I don't have 20 coins. Silly me.`],
              ],
        `No. I don't like things like bribery.`,
        [
            player => [Mood.angry, `No. I don't like things like bribery.`],
            baraek => [Mood.happy, `Heh. If you wanna deal with the Phoenix Gang they're involved in much worse than a bit of bribery.`],
        ],
        `Yes. I'd like to be 20 gold coins richer too.`,
        [player => [Mood.happy, `Yes. I'd like to be 20 gold coins richer too.`]],
    ],
];

/** His menu: the Phoenix Gang first while Reldo's lead is fresh (one fur to sell then, grey wolf's first). */
const menu = (player: Player, business: Business): DialogueTree => {
    const hasFur = carried(player, FUR) > 0;
    const hasGreyWolfFur = carried(player, GREY_WOLF_FUR) > 0;
    const choices: [string, DialogueTree][] = [];
    const leadFresh = gangsOf(player).phoenix === Phoenix.spokenReldo;
    if (leadFresh) {
        choices.push([`Can you tell me where I can find the Phoenix Gang?`, phoenixGang(player)]);
    }
    choices.push([`Can you sell me some furs?`, sellFur(player)], [`Hello. I am in search of a quest.`, quest]);
    if (leadFresh) {
        if (hasGreyWolfFur) {
            choices.push([`Would you like to buy my grey wolf fur?`, buyGreyWolfFur(business)]);
        } else if (hasFur) {
            choices.push([`Would you like to buy my fur?`, buyFur(business)]);
        }
    } else {
        if (hasFur) {
            choices.push([`Would you like to buy my fur?`, buyFur(business)]);
        }
        if (hasGreyWolfFur) {
            choices.push([`Would you like to buy my grey wolf fur?`, buyGreyWolfFur(business)]);
        }
    }
    return [options => choices.flat()];
};

export const talkToBaraek: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'baraek' }];
    const business: Business = {};
    await dialogue(participants, menu(player, business));
    if (business.looksAtFur) {
        player.interfaceState.closeAllSlots();
        if (!(await waitsThere(player, LOOKING_AT_FUR))) {
            return;
        }
        await dialogue(participants, offer(business));
    }
    if (business.buys) {
        player.interfaceState.closeAllSlots();
        if (await buyAll(player, business.buys.fur, business.buys.price)) {
            await dialogue(participants, [player => [Mood.happy, `Thanks!`]]);
        }
    }
};
