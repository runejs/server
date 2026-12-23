import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { teleportIntoTheAbyss } from '@plugins/skills/runecrafting/abyss-teleport.plugin';
import { wornGod } from './other-gods';
import { QUEST_ID, Stage, WILDERNESS_MAGE, WILDERNESS_MAGE_AFTER, stageOf, stateOf } from './stages';

/**
 * The Mage of Zamorak in the Wilderness north of Edgeville, who will not talk there: he sends the player to Varrock, and once the
 * miniquest is done teleports them into the Abyss. What he says up to then is on the films (stages.ts), and so is his refusal to
 * teleport a player he has not warned (llaC11RE_G8, 9:32).
 */
const RUNE_MYSTERIES = 'rs:rune_mysteries';

const talk = (player: Player, as: string, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc: as, key: 'mage' }], tree);

/** The Teleport option, and Yes to his offer of it. */
const teleport = async (player: Player, npc: Npc): Promise<void> => {
    // UNVERIFIED (CQ-67): that it is his answer to "Is this abyss dangerous?" that he waits for. The film's player had not spoken to him
    // since the reward; the OSRS wiki of 2018 says to "speak to the mage of Zamorak after finishing the quest". A film of a player who asked only
    // something else would settle it, and one from before February 2007 that he refused then.
    if (!stateOf(player).warned) {
        await talk(player, WILDERNESS_MAGE_AFTER, [
            mage => [Mood.neutral, 'I cannot let you enter without full warning.\nSpeak to me again in Varrock.'],
        ]);
        return;
    }
    await teleportIntoTheAbyss(player, npc);
};

export const teleportOption: npcInteractionActionHandler = ({ player, npc }) => teleport(player, npc);

const talkAfterwards = async (player: Player, npc: Npc): Promise<void> => {
    const god = wornGod(player);
    if (god) {
        await talk(player, WILDERNESS_MAGE_AFTER, [
            mage => [Mood.angry, god === 'Saradomin' ? "I don't speak to Saradominist filth." : "Pathetic Guthixian...\nDon't bother me."],
        ]);
        return;
    }
    let accepted = false;
    // UNVERIFIED (CQ-65): his words are the RuneScape wiki's transcript, without a date, and the menu Lost City 377's. No film talks to him
    // here after the miniquest; one would settle it.
    await talk(player, WILDERNESS_MAGE_AFTER, [
        mage => [Mood.angry, 'This is no place to talk!\nIf you need help getting out of my sight I can send you to the Abyss?'],
        options => titled('Teleport to the Abyss?', ['Yes', [execute(() => (accepted = true))], 'No', []]),
    ]);
    if (accepted) {
        await teleport(player, npc);
    }
};

export const talkInTheWilderness: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === 'complete') {
        await talkAfterwards(player, npc);
    } else if (stage !== Stage.notStarted) {
        await talk(player, WILDERNESS_MAGE, [mage => [Mood.angry, 'I already told you!\nMeet me in the Varrock Chaos Temple!']]);
    } else if (player.getQuest(RUNE_MYSTERIES).complete) {
        player.setQuestProgress(QUEST_ID, Stage.sentToVarrock);
        await talk(player, WILDERNESS_MAGE, [mage => [Mood.neutral, "Meet me in Varrock's Chaos Temple.\nHere is not the place to talk."]]);
    } else {
        // UNVERIFIED (CQ-64): Lost City 377's, which calls it unconfirmed. A film of a player without Rune Mysteries would settle it.
        await talk(player, WILDERNESS_MAGE, [mage => [Mood.angry, 'This is no place to talk!\nYou should leave.']]);
    }
};
