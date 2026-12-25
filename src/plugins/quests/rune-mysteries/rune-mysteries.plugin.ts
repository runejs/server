import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { type EssenceMineEntrance, teleportToEssenceMine } from '@plugins/skills/runecrafting/essence-mine.plugin';
import { packageOnAubury, talkToAubury, tradeWithAubury } from './aubury';
import { talkToDuke } from './duke-horacio';
import { RUNE_MYSTERIES_JOURNAL } from './journal';
import { notesOnSedridor, talkToSedridor } from './sedridor';
import { QUEST_ID } from './stages';
import { talkToCromperty, talkToDistentor } from './wizards';

/**
 * The wizards' own Teleport option: the 435 cache gives one to Sedridor, Aubury, Wizard Distentor, Wizard Cromperty
 * and Brimstail. Once the quest is done it sends the player straight to the mine, as the dialogue's question does.
 * The refusal before then is the one a video shows (youtube E6fjnTE5vl8 at 3:09, cited by Lost City 377's
 * essence_mine.rs2).
 */
const teleportOption =
    (from: EssenceMineEntrance): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        if (!player.getQuest(QUEST_ID).complete) {
            player.sendMessage('You need to have completed the Rune Mysteries Quest to use this feature.');
            return;
        }
        await teleportToEssenceMine(player, npc, from);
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
                    rewardText: ['Runecrafting skill', 'Air talisman'],
                    itemId: gameId('rs:air_talisman'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_3',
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
        { type: 'npc_interaction', npcs: 'rs:wizard_distentor', options: 'talk-to', walkTo: true, handler: talkToDistentor },
        { type: 'npc_interaction', npcs: 'rs:wizard_cromperty', options: 'talk-to', walkTo: true, handler: talkToCromperty },
        { type: 'npc_interaction', npcs: 'rs:wizard_distentor', options: 'teleport', walkTo: true, handler: teleportOption('distentor') },
        { type: 'npc_interaction', npcs: 'rs:wizard_cromperty', options: 'teleport', walkTo: true, handler: teleportOption('cromperty') },
        { type: 'npc_interaction', npcs: 'rs:brimstail', options: 'teleport', walkTo: true, handler: teleportOption('brimstail') },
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
    ],
};
