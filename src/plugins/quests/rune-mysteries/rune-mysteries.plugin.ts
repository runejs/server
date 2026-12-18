import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import type { Npc } from '@engine/world/actor/npc';
import { packageOnAubury, talkToAubury, tradeWithAubury } from './aubury';
import { talkToDuke } from './duke-horacio';
import { teleportToEssenceMine, usePortal, type EssenceMineExit } from './essence-mine';
import { RUNE_MYSTERIES_JOURNAL } from './journal';
import { notesOnSedridor, talkToSedridor } from './sedridor';
import { QUEST_ID } from './stages';

/**
 * The wizards' own Teleport option (the 435 cache gives Sedridor and Aubury one; 2004scape's NPCs have none). Once
 * the quest is done it sends the player straight to the mine, as the dialogue's question does.
 * The refusal before then is not recorded anywhere we have; it is worded as the game's other quest gates are.
 */
const teleportOption =
    (exit: EssenceMineExit): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        if (!player.getQuest(QUEST_ID).complete) {
            player.sendMessage('You need to have completed the Rune Mysteries Quest to use this feature.');
            return;
        }
        await teleportToEssenceMine(player, npc, exit);
    };

export default {
    pluginId: 'rs:rune_mysteries_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 43,
            name: 'Rune Mysteries',
            points: 1,
            journalHandler: RUNE_MYSTERIES_JOURNAL,
            onComplete: {
                questCompleteWidget: {
                    rewardText: ['Runecrafting skill', 'Air Talisman'],
                    itemId: gameId('rs:air_talisman'),
                    modelZoom: 250,
                },
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:duke_horacio', options: 'talk-to', walkTo: true, handler: talkToDuke },
        { type: 'npc_interaction', npcs: 'rs:sedridor', options: 'talk-to', walkTo: true, handler: talkToSedridor },
        { type: 'npc_interaction', npcs: 'rs:sedridor', options: 'teleport', walkTo: true, handler: teleportOption('sedridor') },
        { type: 'npc_interaction', npcs: 'rs:aubury', options: 'talk-to', walkTo: true, handler: talkToAubury },
        { type: 'npc_interaction', npcs: 'rs:aubury', options: 'trade', walkTo: true, handler: tradeWithAubury },
        { type: 'npc_interaction', npcs: 'rs:aubury', options: 'teleport', walkTo: true, handler: teleportOption('aubury') },
        {
            type: 'item_on_npc',
            npcs: 'rs:sedridor',
            itemIds: 'rs:notes',
            walkTo: true,
            handler: ({ player, npc }: { player: Player; npc: Npc }) => notesOnSedridor(player, npc),
        },
        {
            type: 'item_on_npc',
            npcs: 'rs:aubury',
            itemIds: 'rs:research_package',
            walkTo: true,
            handler: ({ player, npc }: { player: Player; npc: Npc }) => packageOnAubury(player, npc),
        },
        { type: 'object_interaction', objectIds: 'rs:object/2492', options: 'use', walkTo: true, handler: usePortal },
    ],
};
