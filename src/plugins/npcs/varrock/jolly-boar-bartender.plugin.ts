import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The bartender of the Jolly Boar Inn, north-east of Varrock (731): beer for two coins, a hint and some gossip. The words
 * are the OSRS wiki's Transcript:Bartender (Jolly Boar Inn) (rev 14401734), which Lost City 377's bartender.rs2 agrees
 * with word for word; its moods, and what the player is told of the beer. Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts).
 */
const BEER_PRICE = 2;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let buys = false;
    await dialogue(participants, [
        bartender => [Mood.happy, `Can I help you?`],
        options => [
            `I'll have a beer please.`,
            [
                player => [Mood.happy, `I'll have a pint of beer please.`],
                bartender => [Mood.happy, `Ok, that'll be two coins please.`],
                execute(() => (buys = true)),
            ],
            `Any hints where I can go adventuring?`,
            [
                player => [Mood.happy, `Any hints on where I can go adventuring?`],
                bartender => [Mood.quiz, `Ooh, now. Let me see...`],
                bartender => [
                    Mood.quiz,
                    `Well there is the Varrock sewers. There are tales of untold horrors coming out at night and stealing babies from houses.`,
                ],
                player => [Mood.happy, `Sounds perfect! Where's the entrance?`],
                bartender => [Mood.quiz, `It's just to the east of the palace.`],
            ],
            `Heard any good gossip?`,
            [
                player => [Mood.happy, `Heard any gossip?`],
                bartender => [
                    Mood.confused,
                    `I'm not that well up on the gossip out here. I've heard that the bartender in the Blue Moon Inn has gone a little crazy, he keeps claiming he is part of something called an online game.`,
                ],
                bartender => [Mood.confused, `What that means, I don't know. That's probably old news by now though.`],
            ],
            ...extra.options,
        ],
    ]);
    await extra.follow();
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < BEER_PRICE) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear, I don't seem to have enough money.`]]);
        return;
    }
    payCoins(player, BEER_PRICE);
    giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
    player.sendMessage('You buy a pint of beer.');
};

export default {
    pluginId: 'rs:jolly_boar_bartender',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:bartender', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
