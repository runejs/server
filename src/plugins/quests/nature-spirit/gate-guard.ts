import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, isDone, stageOf } from './stages';

/** Ulizius, at Mort Myre's gate: mort_myre_gate_guard.rs2; his words recorded or in a later game's transcript, but for one; the faces Lost City's. */
const STRICT = `Absolutely not. I've been given strict instructions not to let anyone through. It's just too dangerous. No one gets in without Drezels say so!`;

export const talkToUlizius = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const answers = (): DialogueTree => {
        if (isDone(player)) {
            return [
                ulizius => [Mood.happy, `Yes of course my friend, you seem to be able to handle yourself with those ghasts really well.`],
            ];
        }
        if (stageOf(player) === Stage.notStarted) {
            return [
                ulizius => [Mood.scared, STRICT],
                player => [Mood.neutral, `Where is Drezel?`],
                ulizius => [
                    Mood.scared,
                    `Oh, he's in the temple, just go back over the bridge, down the ladder and along the hallway, you can't miss him.`,
                ],
            ];
        }
        return [
            ulizius => [Mood.scared, STRICT],
            player => [Mood.neutral, `But I'm doing a quest for Drezel!`],
            ulizius => [Mood.scared, `Ok, on your way then!`],
        ];
    };
    await dialogue(
        [player, { npc, key: 'ulizius' }],
        [
            player => [Mood.neutral, `Hello there.`],
            ulizius => [Mood.scared, `What... Oh, don't creep up on me like that... I thought you were a Ghast!`],
            player => [Mood.neutral, `Can I go through the gate please?`],
            ...answers(),
        ],
    );
};
