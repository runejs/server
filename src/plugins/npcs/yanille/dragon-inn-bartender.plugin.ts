import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The bartender of the Dragon Inn, Yanille (739). His talk is the OSRS wiki's Transcript:Bartender (Dragon Inn) (rev
 * 14329084), with the cheap beer for 2 coins the Hand in the Sand (Jan 2006) asks for; Lost City 377's bartender.rs2
 * (289's) has the two other drinks only and guesses why, and research NS-40 dates the beer to that quest (2009scape has
 * it too). Dragon Bitter 2, Greenman's Ale 10, each with its message; the cheap beer with its item box and "Have a super
 * day!". A drink a full inventory cannot hold lands at the player's feet. The moods are the script's; the cheap beer's
 * lines, which it lacks, take the neutral face (needs-source). Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts).
 */
interface Drink {
    item: string;
    price: number;
}

const DRAGON_BITTER: Drink = { item: 'rs:dragon_bitter', price: 2 };
const GREENMANS_ALE: Drink = { item: 'rs:greenman_s_ale', price: 10 };
const CHEAP_BEER: Drink = { item: 'rs:beer', price: 2 };

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let drink: Drink | null = null;
    await dialogue(participants, [
        bartender => [Mood.quiz, `What can I get you?`],
        player => [Mood.quiz, `What's on the menu?`],
        bartender => [Mood.happy, `Dragon Bitter and Greenman's Ale, oh and some cheap beer.`],
        options => [
            `I'll give it a miss I think.`,
            [
                player => [Mood.neutral, `I'll give it a miss I think.`],
                bartender => [Mood.happy, `Come back when you're a little thirstier.`],
            ],
            `I'll try the Dragon Bitter.`,
            [
                player => [Mood.happy, `I'll try the Dragon Bitter.`],
                bartender => [Mood.happy, `Ok, that'll be two coins.`],
                execute(() => (drink = DRAGON_BITTER)),
            ],
            `Can I have some Greenman's Ale?`,
            [
                player => [Mood.quiz, `Can I have some Greenman's Ale?`],
                bartender => [Mood.happy, `Ok, that'll be ten coins.`],
                execute(() => (drink = GREENMANS_ALE)),
            ],
            // UNVERIFIED (NS-40): the cheap beer is OSRS's and 2009scape's; a guide of Dec 2005 has two drinks, and the quest that
            // needs it is from Jan 2006. A screenshot from after that would settle it, and its lines' faces, neutral here.
            `One cheap beer please!`,
            [
                player => [Mood.neutral, `One cheap beer please!`],
                bartender => [Mood.neutral, `That'll be 2 gold coins please!`],
                execute(() => (drink = CHEAP_BEER)),
            ],
            ...extra.options,
        ],
    ]);
    await extra.follow();
    if (drink) {
        await serve(player, participants, drink);
    }
};

const serve = async (player: Player, participants: Parameters<typeof dialogue>[0], drink: Drink): Promise<void> => {
    if (coinsHeld(player) < drink.price) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear. I don't seem to have enough money.`]]);
        return;
    }
    payCoins(player, drink.price);
    giveOrDrop(player, { itemId: gameId(drink.item), amount: 1 });
    if (drink === CHEAP_BEER) {
        await dialogue(participants, [
            item => ['rs:beer', `You buy a pint of cheap beer.`],
            bartender => [Mood.neutral, `Have a super day!`],
        ]);
    } else {
        player.sendMessage(drink === DRAGON_BITTER ? `You buy a pint of Dragon Bitter.` : `You buy a pint of Greenman's Ale.`);
    }
};

export default {
    pluginId: 'rs:dragon_inn_bartender',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bartender:739',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
