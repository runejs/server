import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { offersBarcrawl } from './stages';
import { orderBarcrawlDrink } from './drinks';
import { pubTalk, serve } from './pub';

/**
 * The Rising Sun Inn's barmaids in Falador, Emily, Kaylee and Tina upstairs: Lost City 377's area_falador/barmaid.rs2
 * (its own 2006 work: two barmaids, where 2004scape had one), the ales and the barcrawl. 377 places Tina without a
 * script; OSRS has her serve as the others do.
 */
const SHORT = ['sad', "Oh dear, I don't seem to have enough money."] as ['sad', string];

export const talkToRisingSunBarmaid: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => {
        const whatAles: DialogueTree = [
            player => [Mood.quiz, 'Hi, what ales are you serving?'],
            barkeeper => [Mood.happy, "Well, you can either have a nice Asgarnian Ale, a Wizard's Mind Bomb or a Dwarven Stout."],
            options => [
                'One Asgarnian Ale, please.',
                [
                    player => [Mood.happy, 'One Asgarnian Ale, please.'],
                    barkeeper => [Mood.happy, "That'll be two gold."],
                    then(() =>
                        serve(player, npc, { item: 'rs:asgarnian_ale', price: 2, bought: 'You buy an Asgarnian Ale.', short: SHORT }),
                    ),
                ],
                "I'll try the Mind Bomb.",
                [
                    player => [Mood.happy, "I'll try the Mind Bomb."],
                    barkeeper => [Mood.happy, "That'll be two gold."],
                    then(() =>
                        serve(player, npc, {
                            item: 'rs:wizards_mind_bomb',
                            price: 2,
                            bought: "You buy a pint of Wizard's Mind Bomb.",
                            short: SHORT,
                        }),
                    ),
                ],
                'Can I have a Dwarven Stout?',
                [
                    player => [Mood.quiz, 'Can I have a Dwarven Stout?'],
                    barkeeper => [Mood.happy, "That'll be three gold."],
                    then(() =>
                        serve(player, npc, {
                            item: 'rs:dwarven_stout',
                            price: 3,
                            bought: 'You buy a pint of Dwarven Stout.',
                            short: SHORT,
                        }),
                    ),
                ],
                "I don't feel like any of those.",
                [player => [Mood.neutral, "I don't feel like any of those."]],
            ],
        ];
        if (!offersBarcrawl(player, 'risingSun')) {
            return whatAles;
        }
        return [
            options => [
                'Hi, what ales are you serving?',
                whatAles,
                "I'm doing Alfred Grimhand's Barcrawl.",
                [then(() => orderBarcrawlDrink(player, npc, 'risingSun'))],
            ],
        ];
    });
