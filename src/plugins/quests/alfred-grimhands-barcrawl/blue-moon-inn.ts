import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk, serve } from './pub';

/**
 * The Blue Moon Inn's bartender in Varrock while the barcrawl is under way: 2004scape's area_varrock/bartender.rs2
 * (bluemoon_bartender), its menu with the barcrawl in it. Other players hear the inn's own plugin.
 */
export const talkToBlueMoonBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        barkeeper => [Mood.quiz, 'What can I do yer for?'],
        options => [
            'A glass of your finest ale please.',
            [
                player => [Mood.happy, 'A glass of your finest ale please.'],
                barkeeper => [Mood.happy, "No problemo. That'll be 2 coins."],
                then(() =>
                    serve(player, npc, {
                        item: 'rs:beer',
                        price: 2,
                        bought: 'You buy a pint of beer.',
                        short: ['sad', "Oh dear. I don't seem to have enough money."],
                    }),
                ),
            ],
            'Can you recommend where an adventurer might make his fortune?',
            [
                player => [Mood.quiz, 'Can you recommend where an adventurer might make his fortune?'],
                barkeeper => [Mood.shifty, "Ooh I don't know if I should be giving away information, makes the computer game too easy."],
                options => [
                    'Oh ah well...',
                    [player => [Mood.confused, 'Oh ah well...']],
                    'Computer game? What are you talking about?',
                    [
                        player => [Mood.confused, 'Computer game? What are you talking about?'],
                        barkeeper => [Mood.shifty, 'This world around us... is a computer game... called RuneScape.'],
                        player => [Mood.confused, "Nope, still don't understand what you are talking about. What's a computer?"],
                        barkeeper => [Mood.shifty, "It's a sort of magic box thing, which can do all sorts of stuff."],
                        player => [Mood.angry, "I give up. You're obviously completely mad!"],
                    ],
                    'Just a small clue?',
                    [
                        player => [Mood.quiz, 'Just a small clue?'],
                        barkeeper => [
                            Mood.shifty,
                            "Go and talk to the bartender at the Jolly Boar Inn, he doesn't seem to mind giving away clues.",
                        ],
                    ],
                ],
            ],
            'Do you know where I can get some good equipment?',
            [
                player => [Mood.quiz, 'Do you know where I can get some good equipment?'],
                barkeeper => [
                    Mood.neutral,
                    "Well, there's the sword shop across the road, or there's also all sorts of shops up around the market.",
                ],
            ],
            ...barcrawlOption(player, npc, 'blueMoon', "I'm doing Alfred Grimhand's Barcrawl.", then),
        ],
    ]);
