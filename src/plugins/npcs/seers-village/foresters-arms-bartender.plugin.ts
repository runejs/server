import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The bartender of the Forester's Arms, Seers' Village (737): Lost City 377's bartender.rs2 (289's), moods and all, which both
 * games' transcripts bear out: beer for 2 coins, a meat pie for 16, stew for 20, refused to a player with no room or too few
 * coins. Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts).
 *
 * UNVERIFIED (RT-1): the messages of what was bought: both transcripts', so of August 2007 or before; the script has none.
 */
interface Order {
    item: string;
    price: number;
    bought: string;
}

const BEER: Order = { item: 'rs:beer', price: 2, bought: 'You buy a pint of beer.' };
const MEAT_PIE: Order = { item: 'rs:meat_pie:0', price: 16, bought: 'You buy a nice hot meat pie.' };
const STEW: Order = { item: 'rs:stew', price: 20, bought: 'You buy a bowl of home made stew.' };

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'bartender' }];
    const extra = extraChoices(player, npc);
    let order: Order | null = null;
    const beer: DialogueTree = [
        player => [Mood.happy, `Beer please.`],
        bartender => [Mood.happy, `One beer coming up. Ok, that'll be two coins.`],
        execute(() => (order = BEER)),
    ];
    const nothing: DialogueTree = [player => [Mood.neutral, `I don't really want anything thanks.`]];

    await dialogue(participants, [
        bartender => [Mood.happy, `Good morning, what would you like?`],
        options => [
            `What do you have?`,
            [
                player => [Mood.quiz, `What do you have?`],
                bartender => [Mood.happy, `Well we have beer, or if you want some food, we have our home made stew and meat pies.`],
                options => [
                    `Beer please.`,
                    beer,
                    `I'll try the meat pie.`,
                    [
                        player => [Mood.happy, `I'll try the meat pie.`],
                        bartender => [Mood.happy, `Ok, that'll be 16 coins.`],
                        execute(() => (order = MEAT_PIE)),
                    ],
                    `Could I have some stew please?`,
                    [
                        player => [Mood.quiz, `Could I have some stew please?`],
                        bartender => [Mood.happy, `A bowl of stew, that'll be 20 coins please.`],
                        execute(() => (order = STEW)),
                    ],
                    `I don't really want anything thanks.`,
                    nothing,
                ],
            ],
            `Beer please.`,
            beer,
            ...extra.options,
            `I don't really want anything thanks.`,
            nothing,
        ],
    ]);
    await extra.follow();
    if (order) {
        await serve(player, participants, order);
    }
};

const serve = async (player: Player, participants: Parameters<typeof dialogue>[0], order: Order): Promise<void> => {
    if (!player.inventory.hasSpace()) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear. I don't seem to have enough space to carry it.`]]);
        return;
    }
    if (coinsHeld(player) < order.price) {
        await dialogue(participants, [player => [Mood.sad, `Oh dear. I don't seem to have enough money.`]]);
        return;
    }
    payCoins(player, order.price);
    player.giveItem(order.item);
    player.sendMessage(order.bought);
};

export default {
    pluginId: 'rs:foresters_arms_bartender',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bartender:737',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
