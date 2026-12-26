import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { KINDS, kindOfItem } from './kinds';

/**
 * The people of West Ardougne "make their living from catching rats and will pay you 100 death runes for a grown cat" or an overgrown one, and
 * for no kitten (Jagex's Pet Guide, article 2580, 2 November 2006). The talk is Lost City 377's civilian.rs2, as Old School's transcript.
 */
const DEATH_RUNE = 'rs:death_rune';
const PAID = 100;
const WITCHS_CAT = 'rs:witch_s_cat';

export const CATS_FOR_SALE = KINDS.filter(({ age }) => age !== 'kitten').map(({ item }) => item);
const hasOneToSell = (player: Player): boolean => CATS_FOR_SALE.some(item => player.inventory.has(item));

/** How each civilian's talk of cats goes on, by what the player has in the pack. */
export const aboutCats = (player: Player): DialogueTree => {
    if (!hasOneToSell(player)) {
        return player.inventory.has(WITCHS_CAT)
            ? [
                  player => [Mood.happy, 'I have a cat...look!'],
                  civilian => [Mood.confused, "Hmmm...doesn't look like it's seen daylight in years. That's not going to catch any mice!"],
              ]
            : [player => [Mood.neutral, "No, you're right, you don't see many around."]];
    }
    return [
        options => [
            'I have a cat that I could sell.',
            [
                player => [Mood.happy, 'I have a cat that I could sell.'],
                civilian => [Mood.happy, "You don't say, is that it ?"],
                player => [Mood.happy, 'Say hello to a real mouse killer!'],
                civilian => [Mood.happy, "Hmmm, not bad, not bad at all. Looks like it's a lively one."],
                player => [Mood.confused, 'Erm...kind of...'],
                civilian => [Mood.neutral, "I don't have much in the way of money. I do have these!"],
                item => [DEATH_RUNE, 'The peasant shows you a sack of Death Runes.'],
                civilian => [
                    Mood.happy,
                    "The dwarves bring them from the mine for us. Tell you what, I'll give you 100 Death Runes for the cat.",
                ],
                options => [
                    "Nope, I'm not parting for that.",
                    [
                        player => [Mood.angry, "Nope, I'm not parting for that."],
                        civilian => [Mood.angry, "Well, I'm not giving you anymore!"],
                    ],
                    "Ok then, you've got a deal.",
                    [
                        player => [Mood.happy, "Ok then, you've got a deal."],
                        civilian => [Mood.happy, "Great! Hand over the cat and I'll give you the runes."],
                    ],
                ],
            ],
            "Nope, they're not easy to get hold of.",
            [player => [Mood.neutral, "Nope, they're not easy to get hold of."]],
        ],
    ];
};

/** The cat used on them is the deal. */
export const sellsCat: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const kind = kindOfItem(item.itemId);
    if (!kind || kind.age === 'kitten' || player.removeFirstItem(item.itemId) === -1) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    giveOrDrop(player, { itemId: gameId(DEATH_RUNE), amount: PAID });
    await dialogue(
        [player, { npc, key: 'civilian' }],
        [
            item => [DEATH_RUNE, 'You hand over the cat.\nYou are given 100 Death Runes.'],
            civilian => [Mood.happy, 'Great, thanks for that!'],
            player => [Mood.happy, "That's ok, take care."],
        ],
    );
};
