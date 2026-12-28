import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { Mood } from '@plugins/quests/mesanim';
import { talkToCedric } from './cedric';
import { MONKS_FRIEND_JOURNAL } from './journal';
import { LADDER, LADDER_AT, climbsDown, ladderHooks } from './ladder';
import { talkToOmad } from './omad';
import { CEDRIC, LAW_RUNE, MONK, OMAD, QUEST_ID, Stage, isDone, monkVarps, stageOf } from './stages';

/** The other monks of the place: ardounge_monk.rs2, and but for one line in a later game's transcript too. The faces are Lost City's. */
const talkToMonk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        npc.say('Peace brother');
    } else if (stage === Stage.looksForBlanket) {
        npc.say('*yawn*');
    } else {
        await dialogue(
            [player, { npc, key: 'monk' }],
            [monk => (isDone(player) ? [Mood.drunk, `*hic* What a party! Wow!`] : [Mood.happy, `Can't wait for the party!`])],
        );
    }
};

export default {
    pluginId: 'rs:monks_friend_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 88,
            name: `Monk's Friend`,
            points: 1,
            journalHandler: MONKS_FRIEND_JOURNAL,
            varps: monkVarps,
            onComplete: {
                /** As on salmoneus.net's picture, kept on 28 February 2007. UNVERIFIED (CQ-115): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: "You have completed the Monk's Friend Quest!",
                    rewardText: ['8 Law Runes', '2000 Woodcutting XP'],
                    itemId: gameId(LAW_RUNE),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    giveOrDrop(player, { itemId: gameId(LAW_RUNE), amount: 8 });
                    player.skills.addExp('woodcutting', 2000);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(OMAD, QUEST_ID, talkToOmad),
        ...classicTalkHooks(CEDRIC, QUEST_ID, talkToCedric),
        ...classicTalkHooks(MONK, QUEST_ID, talkToMonk),
        ...ladderHooks,
        {
            type: 'object_interaction',
            objectIds: `rs:object/${LADDER}` as const,
            at: LADDER_AT,
            options: 'climb-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbsDown,
        },
    ],
};
