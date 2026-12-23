import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Arhein, the Catherby merchant. The OSRS wiki's Transcript:Arhein is rewritten now (his duck and the mayor of Current
 * Affairs); its first revision (11236679, January 2020), before the rewrite, is the source, which Lost City 377's
 * arhein.rs2 (289's) matches line for line but for the player's "No thanks." (the script's "No thank you."). The moods
 * are the script's. Not here: the delivery to Mordred's fort, asked only during Merlin's Crystal (not built), and his
 * treasure trail line. Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'arhein' }],
        [
            arhein => [Mood.happy, `Hello! Would you like to trade?`],
            options => [
                `Yes.`,
                [player => [Mood.neutral, `Sure.`], execute(() => (shop = true))],
                `No thank you.`,
                [player => [Mood.neutral, `No thanks.`]],
                `Is that your ship?`,
                [
                    player => [Mood.quiz, `Is that your ship?`],
                    arhein => [
                        Mood.happy,
                        `Yes, I use it to make deliveries to my customers up and down the coast. These crates here are all ready for my next trip.`,
                    ],
                    options => [
                        `Where do you deliver to?`,
                        [
                            player => [Mood.neutral, `Where do you deliver to?`],
                            arhein => [Mood.happy, `Oh, various places up and down the coast. Mostly Karamja and Port Sarim.`],
                            options => [
                                `I don't suppose I could get a lift anywhere?`,
                                [
                                    player => [Mood.neutral, `I don't suppose I could get a lift anywhere?`],
                                    arhein => [Mood.happy, `Sorry pal, but I'm afraid I'm not quite ready to sail yet.`],
                                    arhein => [
                                        Mood.happy,
                                        `I'm waiting on a big delivery of candles which I need to deliver further along the coast.`,
                                    ],
                                ],
                                `Well, good luck with your business.`,
                                [player => [Mood.neutral, `Well, good luck with your business.`], arhein => [Mood.happy, `Thanks buddy!`]],
                            ],
                        ],
                        `Are you rich then?`,
                        [
                            player => [Mood.neutral, `Are you rich then?`],
                            arhein => [
                                Mood.happy,
                                `Business is going reasonably well... I wouldn't say I was the richest of merchants ever, but I'm doing fairly well all things considered.`,
                            ],
                        ],
                    ],
                ],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/arheinstore')?.open(player);
    }
};

export default {
    pluginId: 'rs:arhein',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:arhein', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
