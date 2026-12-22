import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shiloIsOverrun } from '@plugins/travel/shilo-village';
import { FLEEING } from './fleeing';

/**
 * Obli and Fernahei, who keep Shilo Village's shops. The words are the OSRS wiki's Transcript:Obli (rev 14658921) and
 * Transcript:Fernahei (rev 14658930), which Lost City 377's obli.rs2 and fernahei.rs2 agree with, and their moods. While the
 * village is overrun they only want to get out. Trade is the shops plugin's.
 */
const KEEPERS: Record<string, { welcome: string; shop: string; declined: DialogueTree }> = {
    'rs:obli': {
        welcome: `Welcome to Obli's General Store Bwana! Would you like to see my items?`,
        shop: 'rs:shop/shilojunglestore',
        declined: [],
    },
    'rs:fernahei': {
        welcome: `Welcome to Fernahei's Fishing Shop Bwana! Would you like to see my items?`,
        shop: 'rs:shop/shilofishingshop',
        declined: [keeper => [Mood.neutral, `That's fine and thanks for your interest.`]],
    },
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const { welcome, shop, declined } = KEEPERS[npc.key];
    if (shiloIsOverrun(player)) {
        await dialogue([player, { npc, key: 'villager' }], FLEEING);
        return;
    }
    let trades = false;
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            keeper => [Mood.neutral, welcome],
            options => [
                `Yes please!`,
                [player => [Mood.happy, `Yes please!`], execute(() => (trades = true))],
                `No, but thanks for the offer.`,
                [player => [Mood.neutral, `No, but thanks for the offer.`], ...declined],
            ],
        ],
    );
    if (trades) {
        findShop(shop)?.open(player);
    }
};

export default {
    pluginId: 'rs:shilo_village_shopkeepers',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: Object.keys(KEEPERS),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
