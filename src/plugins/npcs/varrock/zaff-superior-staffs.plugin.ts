import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

const tradeAction: npcInteractionActionHandler = ({ player }) => findShop('rs:zaffs_superior_staffs')?.open(player);

/**
 * Zaff of Zaff's Superior Staffs!, Varrock. His talk is the OSRS wiki's Transcript:Zaff, first revision (11212999):
 * the shop on "Yes, please!", his pun on "No, thank you.". Lost City 377's zaff.rs2 (289's) has the same greeting and
 * choices, a player's line before the shop and no pun; the pun is in 2009scape too, and no source dates it. The other
 * moods are the script's. Not here: his extra battlestaffs (OSRS's Achievement Diaries, 5 Mar 2015) and his beacon
 * ring (What Lies Below, 27 Mar 2007).
 */
const talkToAction: npcInteractionActionHandler = async details => {
    const { player, npc } = details;
    let shop = false;
    await dialogue(
        [player, { npc, key: 'zaff' }],
        [
            zaff => [Mood.happy, `Would you like to buy or sell some staffs?`],
            options => [
                `Yes, please!`,
                [execute(() => (shop = true))],
                `No, thank you.`,
                [
                    player => [Mood.neutral, `No, thank you.`],
                    // UNVERIFIED (MT-3): the pun is OSRS's and 2009scape's, its faces neutral; he was reworked in March 2007, so it
                    // may be from then. A screenshot from before that would settle it.
                    zaff => [Mood.neutral, `Well, 'stick' your head in again if you change your mind.`],
                    player => [Mood.neutral, `Huh, terrible pun! You just can't get the 'staff' these days!`],
                ],
            ],
        ],
    );
    if (shop) {
        tradeAction(details);
    }
};

export default {
    pluginId: 'rs:zaffs_staffs',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:varrock_zaff',
            options: 'trade',
            walkTo: true,
            handler: tradeAction,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:varrock_zaff',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToAction,
        },
    ],
};
