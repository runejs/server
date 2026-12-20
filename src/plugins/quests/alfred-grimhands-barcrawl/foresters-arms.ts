import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { type Sale, type Then, barcrawlOption, pubTalk, serve } from './pub';

/**
 * The Foresters Arms' bartender in Seers' Village: 2004scape's area_seers/bartender.rs2 (foresters_bartender), beer
 * and the house's stew and meat pies, each only with room to carry it.
 */
const sale = (item: string, price: number): Sale => ({
    item,
    price,
    short: ['sad', "Oh dear. I don't seem to have enough money."],
    needsSpace: true,
});

const menu = (player: Player, npc: Npc, then: Then) => ({
    beer: (): DialogueTree => [
        player => [Mood.happy, 'Beer please.'],
        barkeeper => [Mood.happy, "One beer coming up. Ok, that'll be two coins."],
        then(() => serve(player, npc, sale('rs:beer', 2))),
    ],
    stew: (): DialogueTree => [
        player => [Mood.quiz, 'Could I have some stew please?'],
        barkeeper => [Mood.happy, "A bowl of stew, that'll be 20 coins please."],
        then(() => serve(player, npc, sale('rs:stew', 20))),
    ],
    meatPie: (): DialogueTree => [
        player => [Mood.happy, "I'll try the meat pie."],
        barkeeper => [Mood.happy, "Ok, that'll be 16 coins."],
        then(() => serve(player, npc, sale('rs:meat_pie:0', 16))),
    ],
    thanks: (): DialogueTree => [player => [Mood.neutral, "I don't really want anything thanks."]],
});

export const talkToForestersArmsBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => {
        const { beer, stew, meatPie, thanks } = menu(player, npc, then);
        const whatWeHave: DialogueTree = [
            player => [Mood.quiz, 'What do you have?'],
            barkeeper => [Mood.happy, 'Well we have beer, or if you want some food, we have our home made stew and meat pies.'],
            options => [
                'Beer please.',
                beer(),
                "I'll try the meat pie.",
                meatPie(),
                'Could I have some stew please?',
                stew(),
                "I don't really want anything thanks.",
                thanks(),
            ],
        ];
        return [
            barkeeper => [Mood.happy, 'Good morning, what would you like?'],
            options => [
                'What do you have?',
                whatWeHave,
                'Beer please.',
                beer(),
                ...barcrawlOption(player, npc, 'forestersArms', "I'm doing Alfred Grimhand's Barcrawl.", then),
                "I don't really want anything thanks.",
                thanks(),
            ],
        ];
    });
