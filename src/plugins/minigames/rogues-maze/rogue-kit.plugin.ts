import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';

/**
 * The rogue kit: "When clicked, the following will appear and you can create any of the items to replace the kit in your inventory"
 * (Jagex's Knowledge Base, article 1985). The picture of what appears is lost; the question and its answers are the OSRS wiki's
 * Transcript:Rogue kit.
 */
const KIT = 'rs:rogue_kit';
const BUILDS: [name: string, item: string][] = [
    ['Spade', 'rs:spade'],
    ['Chisel', 'rs:chisel'],
    ['Rope', 'rs:rope'],
    ['Tinderbox', 'rs:tinderbox'],
];

const build = async ({ player }: ItemInteractionAction): Promise<void> => {
    const into = (item: string): DialogueTree =>
        // The kit goes first, and leaves its room when it is the last
        [
            execute(() => {
                if (takeOne(player, KIT)) {
                    giveOrDrop(player, { itemId: gameId(item), amount: 1 });
                }
            }),
        ];
    await dialogue(
        [player],
        [
            options =>
                titled(
                    'What do you want to make?',
                    BUILDS.flatMap(([name, item]) => [name, into(item)]),
                ),
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rogue_kit',
    hooks: [{ type: 'item_interaction', widgets: widgets.inventory, itemIds: KIT, options: 'build', handler: build }],
};

export default plugin;
