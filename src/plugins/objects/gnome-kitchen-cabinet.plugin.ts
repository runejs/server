import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { box, give } from '@plugins/skills/cooking/by-hand';

/**
 * The kitchen cabinet by Hudo's in the Grand Tree, which has a knife and the gnome cooks' three moulds for the taking: tip.it's guide
 * of 28 September 2006, and its words the OSRS wiki's Transcript:Kitchen cabinet (rev 15425990).
 */
const CABINET = 'rs:object/17132';
const TOOLS = [
    { choice: 'A knife', item: 'rs:knife', says: 'You take a knife from the knife block.' },
    { choice: 'A batta tin', item: 'rs:batta_tin', says: 'You take a batta tin from the cupboard.' },
    { choice: 'A crunchy tray', item: 'rs:crunchy_tray', says: 'You take a crunchy tray from the cupboard.' },
    { choice: 'A gnome bowl', item: 'rs:gnomebowl_mould', says: 'You take a gnome bowl from the cupboard.' },
];

const search: objectInteractionActionHandler = async ({ player }) => {
    let wanted: (typeof TOOLS)[number] | undefined;
    const choices = [
        ...TOOLS.flatMap((tool): (string | DialogueTree)[] => [tool.choice, [execute(() => (wanted = tool))]]),
        'Nothing.',
        [] as DialogueTree,
    ];
    await dialogue([player], [options => titled('What would you like to take from the cupboard?', choices)]);
    if (!wanted) {
        return;
    }
    if (player.inventory.isFull()) {
        await box(player, `You'll need to clear some space in your backpack before picking anything else up.`);
        return;
    }
    const { item, says } = wanted;
    give(player, [item]);
    await dialogue([player], [item => [gameId(wanted!.item), says]]);
};

export default {
    pluginId: 'rs:gnome_kitchen_cabinet',
    hooks: [{ type: 'object_interaction', objectIds: CABINET, options: 'search', walkTo: true, handler: search }],
} as ContentPlugin;
