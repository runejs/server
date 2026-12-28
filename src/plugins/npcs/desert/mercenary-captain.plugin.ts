import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { isPlayer } from '@engine/world/actor/util';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { captainFalls } from '@plugins/quests/the-tourist-trap/captain';

/**
 * The Mercenary Captain at the gate of the Desert Mining Camp, watched, quest or none (Lost City 377's mercenary_captain.rs2; the
 * OSRS wiki's Transcript:The Tourist Trap has the same). Talking to him is The Tourist Trap's.
 */
const watch = async ({ player }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player],
        [
            text =>
                `You watch the Mercenary Captain for some time.\nHe has a large metal key attached to his belt.\nYou notice that he usually gets his men to do his dirty work.`,
        ],
    );
};

const KEY = 'rs:metal_key';

/**
 * The key to the camp's gate, for whoever has none: into the pack, quest or none, or onto the ground if there is no room. Tip.it's page of 12 October
 * 2006 has him leave bones alone. The box in the tick he dies is recorded (3792, t14948); one who has the key banked is told so in both games of today.
 */
const loseTheKey: npcDeathActionHandler = async ({ killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    captainFalls(killer);
    killer.sendMessage('You kill the captain!');
    if (killer.inventory.has(KEY)) {
        return;
    }
    if (killer.bank.has(KEY)) {
        // Broken as Lost City 377 has it: the chatbox of 2006 does not wrap
        killer.sendMessage(['After killing the captain, you remember that you stored a mining gate key in your', 'bank.']);
        return;
    }
    if (!killer.inventory.hasSpace()) {
        giveOrDrop(killer, { itemId: gameId(KEY), amount: 1 });
        void dialogue(
            [killer],
            [
                item => [
                    KEY,
                    `The mercenary captain drops a metal key on the floor, you try to add it to your inventory, but it won't fit in. You drop the key on the floor.`,
                ],
            ],
        );
        return;
    }
    giveOrDrop(killer, { itemId: gameId(KEY), amount: 1 });
    killer.sendMessage('The mercenary captain drops a metal key on the floor. You quickly grab the key');
    killer.sendMessage('and add it to your inventory.');
    void dialogue(
        [killer],
        [item => [KEY, `The mercenary captain drops a metal key on the floor. You quickly grab the key and add it to your inventory.`]],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:mercenary_captain',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:mercenary_captain', options: 'watch', walkTo: true, handler: watch },
        { type: 'npc_death', npcs: 'rs:mercenary_captain', handler: loseTheKey },
    ],
};

export default plugin;
