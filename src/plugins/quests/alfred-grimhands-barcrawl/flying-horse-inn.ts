import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk, serve } from './pub';

/** The Flying Horse Inn's bartender in East Ardougne: 2004scape's area_ardougne_east/bartender.rs2. */
export const talkToFlyingHorseBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        barkeeper => [Mood.quiz, 'Would you like to buy a drink?'],
        player => [Mood.quiz, 'What do you serve?'],
        barkeeper => [Mood.happy, 'Beer!'],
        options => [
            "I'll have a beer then.",
            [
                player => [Mood.happy, "I'll have a beer then."],
                barkeeper => [Mood.happy, "Ok, that'll be two coins."],
                then(() =>
                    serve(player, npc, {
                        item: 'rs:beer',
                        price: 2,
                        bought: 'You buy a pint of Beer.',
                        short: ['sad', "Oh dear. I don't seem to have enough money."],
                    }),
                ),
            ],
            "I'll not have anything then.",
            [player => [Mood.neutral, "I'll not have anything then."]],
            ...barcrawlOption(player, npc, 'flyingHorse', "I'm doing Alfred Grimhand's Barcrawl.", then),
        ],
    ]);
