import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The bartender of the Rusty Anchor Inn, Port Sarim (734): beer for two coins, and what he has heard of the goblins. The
 * words are the OSRS wiki's Transcript:Bartender (Rusty Anchor Inn) (rev 15257742). The goblins are only a rumour since
 * Goblin Diplomacy's rework of 17 July 2006, whose generals start it; Lost City 377's bartender.rs2 is from before, still
 * starts the quest here, and gives the moods. Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts).
 */
const BEER_PRICE = 2;
const GOBLIN_DIPLOMACY = 'rs:goblin_diplomacy';

const rumours = (player: Player): DialogueTree =>
    player.getQuest(GOBLIN_DIPLOMACY).complete
        ? [bartender => [Mood.neutral, `No, it hasn't been very busy lately.`]]
        : [
              bartender => [
                  Mood.shifty,
                  `Well, there was a guy in here earlier saying the goblins up by the mountain are arguing again, about the colour of their armour of all things.`,
              ],
              bartender => [
                  Mood.angry,
                  `Knowing the goblins it could easily turn into a full blown war, which wouldn't be good. Goblin wars make such a mess of the countryside.`,
              ],
              player => [Mood.neutral, `Well if I have the time I'll go and see if I can knock some sense into them.`],
          ];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let buys = false;
    await dialogue(participants, [
        options => [
            `Could I buy a beer please?`,
            [
                player => [Mood.happy, `Could I buy a beer please?`],
                bartender => [Mood.happy, `Sure, that will be 2 gold coins please.`],
                execute(() => (buys = true)),
            ],
            `Have you heard any rumours here?`,
            [player => [Mood.neutral, `Have you heard any rumours here?`], ...rumours(player)],
            ...extra.options,
        ],
    ]);
    await extra.follow();
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < BEER_PRICE) {
        await dialogue(participants, [player => [Mood.sad, `I don't have enough coins.`]]);
        return;
    }
    if (!(await dialogue(participants, [player => [Mood.happy, `Ok, here you go.`]])) || coinsHeld(player) < BEER_PRICE) {
        return;
    }
    payCoins(player, BEER_PRICE);
    giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
    await dialogue(participants, [text => `You buy a pint of beer!`]);
};

export default {
    pluginId: 'rs:rusty_anchor_bartender',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:rusty_anchor_bartender',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
