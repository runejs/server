import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { setPickupRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import { displayTeaGuarded } from './display-tea';

/**
 * The Tea Seller of Ye olde Tea Shoppe, Varrock. His talk is the OSRS wiki's Transcript:Tea Seller (rev 14632119),
 * standard dialogue, which Lost City 377's tea_seller.rs2 (289's, written from OSRS) matches line for line; the moods
 * are tea_seller.rs2's. "Buy yourself a cup !" is Jagex's spacing (the transcript marks it sic). A player he remembers
 * robbing his stall gets his alarm instead (tea_seller.rs2's stall_owner_alert_guards, thieving's stall-memory). Trade
 * is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    if (await stallOwnerCatchesThief(player, npc)) {
        return;
    }
    let shop = false;
    await dialogue(
        [player, { npc, key: 'seller' }],
        [
            seller => [Mood.happy, `Greetings! Are you in need of refreshment?`],
            options => [
                `Yes please.`,
                [player => [Mood.neutral, `Yes please.`], execute(() => (shop = true))],
                `What are you selling?`,
                [
                    player => [Mood.neutral, `What are you selling?`],
                    seller => [
                        Mood.happy,
                        `Only the most delicious infusion of the leaves of the tea plant. Grown in the exotic regions of this world. Buy yourself a cup !`,
                    ],
                ],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`], seller => [Mood.happy, `Well, if you're sure. You know where to come if you do!`]],
            ],
        ],
    );
    if (shop) {
        findShop('rs:shop/teashop')?.open(player);
    }
};

setPickupRule('display-tea', (player, itemId) => (displayTeaGuarded(player, itemId) ? [] : undefined));

export default {
    pluginId: 'rs:tea_seller',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:tea_seller', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
