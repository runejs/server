import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Louie Legs of Louie's Armoured Legs Bazaar, Al Kharid. His talk is the OSRS wiki's Transcript:Louie Legs (rev
 * 14756097), standard dialogue, which Lost City 377's louie_legs.rs2 (289's) matches but for "No, thank you." (its "No
 * thank you."); the moods are louie_legs.rs2's. Later in the transcript and not here: the corrupted legs and the Al
 * Kharid flyer.
 */
const openShop = (player: Player): void => {
    findShop('rs:louies_armored_legs')?.open(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'louie' }],
        [
            louie => [Mood.neutral, `Hey, wanna buy some armour?`],
            options => [
                `What have you got?`,
                [
                    player => [Mood.neutral, `What have you got?`],
                    louie => [Mood.happy, `I provide items to help you keep your legs!`],
                    execute(() => (shop = true)),
                ],
                `No, thank you.`,
                [player => [Mood.neutral, `No, thank you.`]],
            ],
        ],
    );
    if (shop) {
        openShop(player);
    }
};

export default {
    pluginId: 'rs:louie_armored_legs',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:alkharid_louie',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
        { type: 'npc_interaction', npcs: 'rs:alkharid_louie', options: 'trade', walkTo: true, handler: ({ player }) => openShop(player) },
    ],
};
