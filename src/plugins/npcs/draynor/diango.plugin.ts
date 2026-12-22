import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Diango, who sells toys in Draynor's market and gives holiday items back. The words are the OSRS wiki's Transcript:Diango
 * (rev 14383180), the faces 2009scape's (community). His return screen is the 435's own (468); there is nothing in it, as
 * for any player without a holiday item to their name, until the holidays that give them are built. Trade is the shops
 * plugin's.
 */
const SHOP = 'rs:shop/aprilfoolshorseshop';
const ITEM_RETURN = 468;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let next: 'shop' | 'return' | null = null;
    const toShop = execute(() => (next = 'shop'));
    const spinningPlates: DialogueTree = [
        player => [Mood.quiz, `Spinning plates?`],
        diango => [Mood.laugh, `That's right. There's a funny story behind them, their shipment was held up by thieves.`],
        diango => [
            Mood.laugh,
            `The crate was marked 'Dragon Plates'. Apparently they thought it was some kind of armour, when really it's just a plate with a dragon on it!`,
        ],
        toShop,
    ];
    await dialogue(
        [player, { npc, key: 'diango' }],
        [
            diango => [Mood.happy, `Howdy there partner! Want to see my spinning plates? Or did ya want a holiday item back?`],
            options => [
                `Spinning plates?`,
                spinningPlates,
                `I'd like to check holiday items please!`,
                [
                    player => [Mood.happy, `I'd like to check holiday items please!`],
                    diango => [Mood.happy, `Sure thing, let me just see what you're missing.`],
                    execute(() => (next = 'return')),
                ],
                `What else are you selling?`,
                [player => [Mood.quiz, `What else are you selling?`], toShop],
                `I'm fine, thanks.`,
                [player => [Mood.neutral, `I'm fine, thanks.`]],
            ],
        ],
    );
    if (next === 'shop') {
        findShop(SHOP)?.open(player);
    } else if (next === 'return') {
        player.interfaceState.openWidget(ITEM_RETURN, { slot: 'screen', multi: false });
    }
};

export default {
    pluginId: 'rs:diango',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:diango', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
