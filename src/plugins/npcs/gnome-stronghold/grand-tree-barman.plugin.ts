import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The barman of Blurberry's bar, the Grand Tree (849). No OSRS transcript records him, so his talk is Lost City 377's
 * gnome_barman.rs2 (289's; its greeting from a 2005 screenshot), moods and all: the menu (the bar's shop), a lemon, an
 * orange or a cocktail shaker for 20 coins, and, to a player carrying a gnome cocktail, word that Blurberry buys them.
 * Alfred Grimhand's Barcrawl adds a choice before them (extra-choices.ts).
 */
const INGREDIENT_PRICE = 20;

/** Lost City's gnome_cocktail category: the seven cocktails and their premade bottles (their ids are ours). */
const COCKTAILS = [2028, 2030, 2032, 2034, 2036, 2038, 2040, 2048, 2054, 2064, 2074, 2080, 2084, 2092];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'barman' }];
    const extra = extraChoices(player, npc);
    const hasCocktail = COCKTAILS.some(id => player.inventory.has(id));
    let next: 'menu' | 'ingredient' | null = null;
    let ingredient: string | null = null;

    const pick = (said: string, item: string): DialogueTree => [
        player => [Mood.neutral, said],
        execute(() => {
            ingredient = item;
            next = 'ingredient';
        }),
    ];
    await dialogue(participants, [
        barman => [Mood.happy, `Good day to you. What can I get you to drink?`],
        options => [
            ...extra.options,
            `What do you have?`,
            [
                player => [Mood.quiz, `What do you have.`],
                barman => [Mood.happy, `Here, take a look at our menu.`],
                execute(() => (next = 'menu')),
            ],
            `Nothing thanks.`,
            [player => [Mood.neutral, `Nothing thanks.`], barman => [Mood.neutral, `Ok, take it easy.`]],
            ...(hasCocktail
                ? [
                      `Actually I'd like to sell some drinks.`,
                      [
                          player => [Mood.neutral, `Actually I'd like to sell some drinks.`],
                          barman => [
                              Mood.neutral,
                              `If you want to sell any cocktails you've made yourself I suggest you talk to Blurberry, he's the one who owns the bar.`,
                          ],
                          player => [Mood.neutral, `Thank you.`],
                      ],
                  ]
                : [
                      `Can I buy some ingredients?`,
                      [
                          player => [Mood.quiz, `I was just wanting to buy a cocktail ingredient actually.`],
                          barman => [Mood.quiz, `Sure thing, what did you want?`],
                          options => [
                              `A lemon`,
                              pick(`A lemon.`, 'rs:lemon'),
                              `An orange.`,
                              pick(`An orange.`, 'rs:orange'),
                              `A cocktail shaker.`,
                              pick(`A cocktail shaker.`, 'rs:cocktail_shaker'),
                              `Nothing thanks.`,
                              [player => [Mood.neutral, `Actually nothing thanks.`]],
                          ],
                      ],
                  ]),
        ],
    ]);

    await extra.follow();
    if (next === 'menu') {
        findShop('rs:shop/blurberrybar')?.open(player);
    } else if (next === 'ingredient' && ingredient) {
        await dialogue(participants, [barman => [Mood.neutral, `20 coins please.`]]);
        if (coinsHeld(player) < INGREDIENT_PRICE) {
            player.interfaceState.closeAllSlots();
            player.sendMessage(`You do not have enough money to buy that.`);
            return;
        }
        payCoins(player, INGREDIENT_PRICE);
        giveOrDrop(player, { itemId: gameId(ingredient), amount: 1 });
    }
};

export default {
    pluginId: 'rs:grand_tree_barman',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:barman:849', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
