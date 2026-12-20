import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk, serve } from './pub';

/** The Jolly Boar Inn's bartender, north-east of Varrock: 2004scape's area_varrock/bartender.rs2 (jollyboar_bartender). */
export const talkToJollyBoarBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        barkeeper => [Mood.happy, 'Can I help you?'],
        options => [
            "I'll have a beer please.",
            [
                player => [Mood.happy, "I'll have a pint of beer please."],
                barkeeper => [Mood.happy, "Ok, that'll be two coins please."],
                then(() =>
                    serve(player, npc, {
                        item: 'rs:beer',
                        price: 2,
                        bought: 'You buy a pint of beer.',
                        short: ['sad', "Oh dear, I don't seem to have enough money."],
                    }),
                ),
            ],
            'Any hints where I can go adventuring?',
            [
                player => [Mood.happy, 'Any hints on where I can go adventuring?'],
                barkeeper => [Mood.quiz, 'Ooh, now. Let me see...'],
                barkeeper => [
                    Mood.quiz,
                    'Well there is the Varrock sewers. There are tales of untold horrors coming out at night and stealing babies from houses.',
                ],
                player => [Mood.happy, "Sounds perfect! Where's the entrance?"],
                barkeeper => [Mood.quiz, "It's just to the east of the palace."],
            ],
            'Heard any good gossip?',
            [
                player => [Mood.happy, 'Heard any gossip?'],
                barkeeper => [
                    Mood.confused,
                    "I'm not that well up on the gossip out here. I've heard that the bartender in the Blue Moon Inn has gone a little crazy, he keeps claiming he is part of something called an online game.",
                ],
                barkeeper => [Mood.confused, "What that means, I don't know. That's probably old news by now though."],
            ],
            ...barcrawlOption(player, npc, 'jollyBoar', "I'm doing Alfred Grimhands Barcrawl.", then),
        ],
    ]);
