import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The candle maker of Catherby. The words are the OSRS wiki's Transcript:Candle maker (rev 14905897), which Lost City 377's
 * candle_maker.rs2 agrees with, and its moods. The black candle is Merlin's Crystal's. Trade is the shops plugin's.
 */
const SHOP = 'rs:shop/candleshop';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'maker' }],
        [
            maker => [Mood.happy, `Hi! Would you be interested in some of my fine candles?`],
            options => [
                `Yes Please.`,
                [player => [Mood.neutral, `Yes please.`], execute(() => (trades = true))],
                `No thank you.`,
                [player => [Mood.happy, `No thank you.`]],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:candle_maker',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:candle_maker', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
