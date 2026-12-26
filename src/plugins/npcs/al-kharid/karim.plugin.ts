import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import { HAS_NOT_SEEN_HIM, asksForAvan } from '@plugins/quests/family-crest/asked-of-avan';
import { Mood } from '@plugins/quests/mesanim';
import { logger } from '@runejs/common';

const talkToAction: npcInteractionActionHandler = details => {
    const { player, npc } = details;

    dialogue(
        [player, { npc, key: 'karim' }],
        [
            karim => [Emote.HAPPY, `Would you like to buy a nice kebab? Only one gold.`],
            options => [
                `I think i'll give it a miss.`,
                [player => [Emote.DROWZY, `I think i'll give it a miss.`]],
                `Yes please.`,
                [
                    player => [Emote.HAPPY, `Yes please.`],
                    execute(() => {
                        const inventory = player.inventory;
                        if (inventory.has(gameId('rs:coins'))) {
                            const index = inventory.findIndex(gameId('rs:coins'));
                            const item = inventory.items[index];

                            if (!inventory.hasSpace()) {
                                player.sendMessage(`You don't have enough space in your inventory.`);
                                return;
                            }

                            if (!item) {
                                logger.warn(`Could not find item with id ${gameId('rs:coins')} in player inventory. [Karim plugin]`);
                                return;
                            }

                            inventory.remove(index);
                            if (item.amount !== 1) {
                                inventory.add({ itemId: gameId('rs:coins'), amount: item.amount - 1 });
                            }

                            inventory.add({ itemId: gameId('rs:kebab'), amount: 1 });
                            player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, inventory);
                            return;
                        }

                        if (!inventory.has(gameId('rs:coins'))) {
                            dialogue(
                                [player, { npc, key: 'karim' }],
                                [
                                    player => [Emote.ANGRY, `Oops, I forgot to bring any money with me.`],
                                    karim => [Emote.GENERIC, `Come back when you have some.`],
                                ],
                            );
                        }
                    }),
                ],
                ...asksForAvan(player, [karim => [Mood.neutral, HAS_NOT_SEEN_HIM]]),
            ],
        ],
    );
};

export default {
    pluginId: 'rs:karim',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:alkharid_karim',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToAction,
        },
    ],
};
