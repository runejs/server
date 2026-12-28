import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { Emote, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The Blue Moon Inn's bartender, Varrock. His talk is the OSRS wiki's Transcript:Bartender (Blue Moon Inn) (rev
 * 15386423): its "Historical" section, the text before OSRS rewrote it ("a computer game... called RuneScape", where OSRS
 * now has "an online game... called Old School RuneScape"), which Lost City 377's bartender.rs2 (289's) matches line for
 * line; the moods and "You buy a pint of beer." are bartender.rs2's. Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts)
 * and his treasure trail lines.
 */
const BEER_PRICE = 2;

const talkToBartender: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let buys = false;
    await dialogue(participants, [
        bartender => [Mood.quiz, `What can I do yer for?`],
        options => [
            `A glass of your finest ale please.`,
            [
                player => [Mood.happy, `A glass of your finest ale please.`],
                bartender => [Mood.happy, `No problemo. That'll be 2 coins.`],
                execute(() => (buys = true)),
            ],
            `Can you recommend where an adventurer might make his fortune?`,
            [
                player => [Mood.quiz, `Can you recommend where an adventurer might make his fortune?`],
                bartender => [Mood.shifty, `Ooh I don't know if I should be giving away information, makes the computer game too easy.`],
                options => [
                    `Oh ah well...`,
                    [player => [Mood.confused, `Oh ah well...`]],
                    `Computer game? What are you talking about?`,
                    [
                        player => [Mood.confused, `Computer game? What are you talking about?`],
                        bartender => [Mood.shifty, `This world around us... is a computer game... called RuneScape.`],
                        player => [Mood.confused, `Nope, still don't understand what you are talking about. What's a computer?`],
                        bartender => [Mood.shifty, `It's a sort of magic box thing, which can do all sorts of stuff.`],
                        player => [Mood.angry, `I give up. You're obviously completely mad!`],
                    ],
                    `Just a small clue?`,
                    [
                        player => [Mood.quiz, `Just a small clue?`],
                        bartender => [
                            Mood.shifty,
                            `Go and talk to the bartender at the Jolly Boar Inn, he doesn't seem to mind giving away clues.`,
                        ],
                    ],
                ],
            ],
            `Do you know where I can get some good equipment?`,
            [
                player => [Mood.quiz, `Do you know where I can get some good equipment?`],
                bartender => [
                    Mood.neutral,
                    `Well, there's the sword shop across the road, or there's also all sorts of shops up around the market.`,
                ],
            ],
            ...extra.options,
        ],
    ]);
    await extra.follow();
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < BEER_PRICE) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear. I don't seem to have enough money.`]]);
        return;
    }
    payCoins(player, BEER_PRICE);
    giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
    player.sendMessage(`You buy a pint of beer.`);
};

const CABBAGE_PRICE = 2;

/** Asked of the pack as it is by then: coins can be moved about in it, and dropped, while his menu is up. */
const sellCabbage = (player: Player): void => {
    if (!player.inventory.hasSpace()) {
        player.sendMessage(`You don't have enough space in your inventory.`);
        return;
    }
    payCoins(player, CABBAGE_PRICE);
    giveOrDrop(player, { itemId: gameId('rs:cabbage'), amount: 1 });
};

const talkToCook: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'cook' }],
        [
            cook => [Emote.ANGRY, `What do you want? I'm busy!`],
            options => [
                `Can you sell me any food?`,
                [
                    player => [Emote.WONDERING, `Can you sell me any food?`],
                    cook => [
                        Emote.GENERIC,
                        `I suppose I could sell you some cabbage, if you're willing to pay for it. Cabbage is good for you.`,
                    ],
                    leadTo(player =>
                        coinsHeld(player) < CABBAGE_PRICE
                            ? [
                                  player => [Emote.VERY_SAD, `Oh, I haven't got any money.`],
                                  cook => [Emote.ANGRY, `Why are you asking me to sell you food if you haven't got any money? Go away!`],
                              ]
                            : [
                                  options => [
                                      `Alright I'll buy a cabbage.`,
                                      [
                                          player => [Emote.HAPPY, `Alright I'll buy a cabbage.`],
                                          execute(() => sellCabbage(player)),
                                          cook => [Emote.HAPPY, `It's a deal. Now, make sure you eat it all up. Cabbage is good for you.`],
                                      ],
                                      `No thanks, I don't like cabbage.`,
                                      [
                                          player => [Emote.GENERIC, `No thanks, I don't like cabbage.`],
                                          cook => [Emote.SAD, `Bah! People these days only appreciate junk food.`],
                                      ],
                                  ],
                              ],
                    ),
                ],
                `Can you give me any free food?`,
                [
                    // PLAYER: Can you give me any free food?
                    player => [Emote.GENERIC, `Can you give me any free food?`],
                    cook => [Emote.GENERIC, `Can you give me any free money?`],
                    player => [Emote.GENERIC, `Why should I give you free money?`],
                    cook => [Emote.GENERIC, `Why should I give you free food?`],
                    player => [Emote.GENERIC, `Oh, forget it.`],
                ],
                `I don't want anything from this horrible kitchen.`,
                [
                    player => [Emote.SHOCKED, `I don't want anything from this horrible kitchen.`],
                    cook => [Emote.ANGRY, `How dare you? I put a lot of effort into cleaning this kitchen.`],
                    cook => [Emote.ANGRY, `My daily sweat and elbow-grease keep this kitchen clean!`],
                    player => [Emote.GENERIC, `Ewww!`],
                    cook => [Emote.SAD, `Oh, just leave me alone.`],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:blue_moon_inn_dialogue',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:blue_moon_inn_bartender',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talkToBartender,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:blue_moon_inn_charlie',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talkToCook,
        },
    ],
};
