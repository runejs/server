import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { askCarter, isCurseLifted } from '@plugins/quests/spirits-of-the-elid/neighbours';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { plainTalk } from '../talk/plain-talk';

/**
 * The monkeys that keep the rug merchants company, and Ali the Carter, who sells water in Nardah for as long as its fountain is dry: the
 * OSRS wiki's Transcript:Monkey (magic carpet) (rev 15033159) and Ali the Carter (rev 14973995), who has
 * less to laugh about after Spirits of the Elid. A monkey is understood with an m'speak amulet on.
 *
 * UNVERIFIED (CW-122): that they said this in 2006 (both games have 26 of its 28 sentences, so of August 2007 or before), and their faces. A film of 2005 to
 * 2007 would settle it.
 */
const MONKEYS = ['rs:monkey:2301', 'rs:unnamed_2302', 'rs:unnamed_2303'];
const SPEAK_AMULET = 'rs:m_speak_amulet';
const BANANA = 'rs:banana';
const WATER = 'rs:waterskin_4';
const WATER_PRICE = 1000;

const cute: DialogueTree = [player => [Mood.happy, `Who's a cute little monkey?`]];
const gonk: DialogueTree = [...cute, npc => [Mood.neutral, `Ukkuk oook! Eeek aka, ahh aka gonk.`]];
const wantsABanana = (player: Player): DialogueTree => [
    ...cute,
    npc => [Mood.angry, `Who's an ugly human? Give me a banana!`],
    player => [Mood.confused, `What's up with you?`],
    npc => [Mood.angry, `Stupid human! Give monkey a banana!`],
    ...(player.inventory.has(BANANA)
        ? [
              options => [
                  `Give the monkey a banana.`,
                  [
                      execute(() => player.removeFirstItem(BANANA)),
                      npc => [Mood.laugh, `Ha ha! Smelly human gave monkey a banana.`],
                      player => [Mood.angry, `Wow you're one nasty piece of work. Have you ever heard of gratitude?`],
                      npc => [Mood.angry, `Hey baldy, give monkey another banana!`],
                      player => [Mood.angry, `Just because I'm not covered in fur doesn't make me bald, you cheeky monkey.`],
                      npc => [Mood.angry, `Monkey wants another banana now! Give me, give me!`],
                      player => [Mood.angry, `Look I've had it with you, you little degenerate.`],
                  ],
                  `Don't give it a banana.`,
                  [player => [Mood.angry, `I'll not give you a banana until you learn manners.`]],
              ],
          ]
        : [
              player => [Mood.sad, `Sorry monkey, I don't have any bananas.`],
              npc => [Mood.angry, `Aghhh. You're a rubbish human, get monkey a banana now.`],
          ]),
];

const criesHisWater: DialogueTree[number] = npc => [
    Mood.happy,
    `Water, water get your fresh water here, 1000 coins a waterskin, a bargain in these difficult times.`,
];
const businessDriedUp: DialogueTree = [
    player => [Mood.quiz, `You look glum.`],
    npc => [Mood.sad, `Business here really seems to have dried up. I had a good thing going here and you spoiled it.`],
    player => [Mood.neutral, `Well it serves you right really. Taking advantage of people like that.`],
    npc => [Mood.quiz, `So want to buy some water?`],
    player => [Mood.quiz, `How much?`],
    npc => [Mood.neutral, `To you 1000 coins for a waterskin!`],
];

const carter = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    let buys = false;
    await dialogue(
        [player, { npc, key: 'npc' }],
        [
            ...(isCurseLifted(player) ? businessDriedUp : [criesHisWater]),
            options => [
                ...(isCurseLifted(player)
                    ? []
                    : [
                          `That's extortionate! Why so much?`,
                          [
                              player => [Mood.angry, `That's extortionate! Why so much?`],
                              npc => [Mood.neutral, `Well it's the cheapest water you'll find in this town.`],
                              ...askCarter(player),
                          ] as DialogueTree,
                      ]),
                isCurseLifted(player) ? `Ok, I feel sorry for you.` : `Ok, I'll buy some!`,
                [execute(() => (buys = true))],
                `I think I'll give it a miss.`,
                [player => [Mood.neutral, `I think I'll give it a miss.`]],
            ],
        ],
    );
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < WATER_PRICE) {
        await dialogue([player], [text => `You don't have 1000 coins to buy the water with.`]);
        return;
    }
    payCoins(player, WATER_PRICE);
    giveOrDrop(player, { itemId: gameId(WATER), amount: 1 });
    await dialogue([player], [text => `You buy a full waterskin for 1000 coins!`]);
};

export default {
    pluginId: 'rs:desert_carters_and_monkeys',
    hooks: [
        plainTalk(MONKEYS, player => (player.isItemEquipped(SPEAK_AMULET) ? wantsABanana(player) : gonk)),
        { ...plainTalk('rs:ali_the_carter', []), handler: carter },
    ],
} as ContentPlugin;
