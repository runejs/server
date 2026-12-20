import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk, serve } from './pub';

/**
 * The Rusty Anchor's bartender in Port Sarim: 2004scape's area_port_sarim/bartender.rs2 (rustyanchor_bartender). Its
 * other option, the goblin rumour that started Goblin Diplomacy, went with the quest's rework of July 2006 (the
 * generals start it now): the bartender has heard nothing more, as 2004scape has him say once the quest is begun.
 */
export const talkToRustyAnchorBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        options => [
            'Could I buy a beer please?',
            [
                player => [Mood.happy, 'Could I buy a beer please?'],
                barkeeper => [Mood.happy, 'Sure, that will be 2 gold coins please.'],
                then(() =>
                    serve(player, npc, {
                        item: 'rs:beer',
                        price: 2,
                        boughtBox: 'You buy a pint of beer!',
                        short: ['sad', "I don't have enough coins."],
                        paying: ['happy', 'Ok, here you go.'],
                    }),
                ),
            ],
            'Have you heard any more rumours in here?',
            [
                player => [Mood.neutral, 'Have you heard any more rumours in here?'],
                barkeeper => [Mood.neutral, "No, it hasn't been very busy lately."],
            ],
            ...barcrawlOption(player, npc, 'rustyAnchor', "I'm doing Alfred Grimhand's barcrawl.", then),
        ],
    ]);
