import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The Dancing Donkey Inn's bartender, Varrock (732). His talk is the OSRS wiki's Transcript:Bartender (Dancing Donkey
 * Inn) (rev 14289086), which Lost City 377's bartender.rs2 (289's) matches line for line; the moods and the game
 * messages ("You don't have enough gold!", "You buy a pint of beer.") are bartender.rs2's, which the transcript leaves
 * out as it does every game message.
 */
const PRICE = 2;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    let buys = false;
    const yes = [
        player => [Mood.happy, `Yes please!`],
        bartender => [Mood.happy, `Ok then, that's two gold coins please.`],
        execute(() => (buys = true)),
    ];
    const no = [player => [Mood.neutral, `No thanks.`], bartender => [Mood.confused, `Let me know if you change your mind.`]];
    await dialogue(participants, [
        player => [Mood.happy, `Hello.`],
        bartender => [Mood.happy, `Good day to you, brave adventurer. Can I get you a refreshing beer?`],
        options => [
            `Yes please!`,
            yes,
            `No thanks.`,
            no,
            `How much?`,
            [
                player => [Mood.quiz, `How much?`],
                bartender => [Mood.happy, `Two gold pieces a pint. So, what do you say?`],
                options => [`Yes please!`, yes, `No thanks.`, no],
            ],
        ],
    ]);
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < PRICE) {
        player.sendMessage(`You don't have enough gold!`);
        return;
    }
    payCoins(player, PRICE);
    giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
    await dialogue(participants, [bartender => [Mood.happy, `Cheers!`], player => [Mood.happy, `Cheers!`]]);
    player.sendMessage(`You buy a pint of beer.`);
};

export default {
    pluginId: 'rs:dancing_donkey_bartender',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bartender:732',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
