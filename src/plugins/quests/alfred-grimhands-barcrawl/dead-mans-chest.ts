import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk, serve } from './pub';

/**
 * The Dead Man's Chest's bartender in Brimhaven: 2004scape's area_brimhaven/bartender.rs2 (deadmans_bartender). Its
 * rum checks for 3 coins and takes 27; here it wants the 27 it asks for.
 */
const SHORT = ['sad', "Oh dear. I don't seem to have enough money."] as ['sad', string];

export const talkToDeadMansChestBartender: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        barkeeper => [Mood.laugh, 'Yohoho me hearty what would you like to drink?'],
        options => [
            'Nothing, thank you.',
            [player => [Mood.neutral, 'Nothing, thank you.']],
            'A pint of Grog please.',
            [
                player => [Mood.happy, 'A pint of Grog please.'],
                barkeeper => [Mood.happy, "One grog coming right up, that'll be three coins."],
                then(() => serve(player, npc, { item: 'rs:grog', price: 3, bought: 'You buy a pint of Grog.', short: SHORT })),
            ],
            'A bottle of rum please.',
            [
                player => [Mood.happy, 'A bottle of rum please.'],
                barkeeper => [Mood.happy, "That'll be 27 coins."],
                then(() => serve(player, npc, { item: 'rs:karamjan_rum', price: 27, bought: 'You buy a bottle of rum.', short: SHORT })),
            ],
            ...barcrawlOption(player, npc, 'deadMansChest', "I'm doing Alfred Grimhand's barcrawl.", then),
        ],
    ]);
