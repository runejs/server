import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The owner of Varrock's fancy dress shop. The talk is Lost City 377's fancy_dress_shop_owner.rs2, words and moods; OSRS
 * has given the shop to Iffie. Trade is the shops plugin's.
 */
const SHOP = 'rs:shop/fancyclothesstore';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'owner' }],
        [
            owner => [Mood.happy, `Now you look like someone who goes to a lot of fancy dress parties.`],
            player => [Mood.confused, `Errr...what are you saying exactly?`],
            owner => [Mood.happy, `I'm just saying that perhaps you would like to peruse my selection of garments.`],
            options => [
                `I think I might just leave the perusing for now thanks.`,
                [player => [Mood.neutral, `I think I might just leave the perusing for now, thanks.`]],
                `Okay, lets see what you've got then.`,
                [player => [Mood.happy, `Okay, lets see what you've got then.`], execute(() => (trades = true))],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:fancy_dress_shop_owner',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:fancy_dress_shop_owner',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
