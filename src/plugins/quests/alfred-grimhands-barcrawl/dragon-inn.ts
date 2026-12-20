import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk, serve } from './pub';

/** The Dragon Inn's bartender in Yanille: 2004scape's area_yanille/bartender.rs2 (dragon_bartender). */
const SHORT = ['sad', "Oh dear. I don't seem to have enough money."] as ['sad', string];

export const talkToDragonInnBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        barkeeper => [Mood.quiz, 'What can I get you?'],
        player => [Mood.quiz, "What's on the menu?"],
        barkeeper => [Mood.happy, "Dragon Bitter and Greenman's Ale."],
        options => [
            "I'll give it a miss I think.",
            [
                player => [Mood.neutral, "I'll give it a miss I think."],
                barkeeper => [Mood.happy, "Come back when you're a little thirstier."],
            ],
            "I'll try the Dragon Bitter.",
            [
                player => [Mood.happy, "I'll try the Dragon Bitter."],
                barkeeper => [Mood.happy, "Ok, that'll be two coins."],
                then(() =>
                    serve(player, npc, { item: 'rs:dragon_bitter', price: 2, bought: 'You buy a pint of Dragon Bitter.', short: SHORT }),
                ),
            ],
            "Can I have some Greenman's Ale?",
            [
                player => [Mood.quiz, "Can I have some Greenman's Ale?"],
                barkeeper => [Mood.happy, "Ok, that'll be ten coins."],
                then(() =>
                    serve(player, npc, { item: 'rs:greenman_s_ale', price: 10, bought: "You buy a pint of Greenman's Ale.", short: SHORT }),
                ),
            ],
            ...barcrawlOption(player, npc, 'dragonInn', "I'm doing Alfred Grimhand's Barcrawl.", then),
        ],
    ]);
