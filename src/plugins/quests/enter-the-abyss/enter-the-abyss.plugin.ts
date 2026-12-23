import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { onEssenceMineArrival } from '@plugins/skills/runecrafting/essence-mine.plugin';
import { scryTheMine } from './scrying-orb';
import { COMPLETE, QUEST_ID, VARP, VARROCK_MAGE, WILDERNESS_MAGE, WILDERNESS_MAGE_AFTER } from './stages';
import { talkInVarrock } from './varrock-mage';
import { talkInTheWilderness, teleportOption } from './wilderness-mage';

/** "I also offer you 1000 points of experience in RuneCrafting for your trouble." */
const REWARD_RUNECRAFT_XP = 1000;

onEssenceMineArrival('enter-the-abyss', scryTheMine);

export default {
    pluginId: 'rs:enter_the_abyss_quest',
    quests: [
        // A miniquest: no line in the quest tab, no points, no scroll (the films show none)
        new Quest({
            id: QUEST_ID,
            name: 'Enter the Abyss',
            points: 0,
            journalHandler: {},
            varps: quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }],
            onComplete: { giveRewards: (player: Player): void => player.skills.runecrafting.addExp(REWARD_RUNECRAFT_XP) },
        }),
    ],
    hooks: [
        ...classicTalkHooks([WILDERNESS_MAGE, WILDERNESS_MAGE_AFTER], QUEST_ID, talkInTheWilderness),
        ...classicTalkHooks(VARROCK_MAGE, QUEST_ID, talkInVarrock),
        { type: 'npc_interaction', npcs: WILDERNESS_MAGE_AFTER, options: 'teleport', walkTo: true, handler: teleportOption },
    ],
};
