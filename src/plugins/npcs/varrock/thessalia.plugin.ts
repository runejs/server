import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Thessalia's clothes shop in Varrock, 2004scape's thessalia.rs2 and its `clotheshop` (varrock.inv: stock, title and
 * rates). Prince Ali Rescue's disguise needs her pink skirt. Her clothing makeover (the tailor interfaces, 500 coins)
 * and the holiday items she hands back are not built; the makeover's option is left out until they are.
 */
const SHOP = 'rs:thessalias_fine_clothes';

const openShop = (player: Player): void => {
    findShop(SHOP)?.open(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let shop = false;
    await dialogue(
        [player, { npc, key: 'thessalia' }],
        [
            thessalia => [Mood.quiz, `Do you want to buy any fine clothes?`],
            options => [
                `What have you got?`,
                [
                    player => [Mood.quiz, `What have you got?`],
                    thessalia => [
                        Mood.happy,
                        `Well, I have a number of fine pieces of clothing on sale or, if you prefer I can offer you an exclusive, total clothing makeover?`,
                    ],
                    // 2004scape asks "makeover or clothes?" here; with no makeover built, only the clothes are offered
                    options => [
                        `I'd just like to buy some clothes.`,
                        [player => [Mood.neutral, `I'd just like to buy some clothes.`], execute(() => (shop = true))],
                    ],
                ],
                `No, thank you.`,
                [player => [Mood.neutral, `No, thank you.`], thessalia => [Mood.happy, `Well, please return if you change your mind.`]],
            ],
        ],
    );
    if (shop) {
        openShop(player);
    }
};

export default {
    pluginId: 'rs:thessalia',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:thessalia', options: 'talk-to', walkTo: true, handler: talk },
        { type: 'npc_interaction', npcs: 'rs:thessalia', options: 'trade', walkTo: true, handler: ({ player }) => openShop(player) },
    ],
};
