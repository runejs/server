import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { nearestTo } from '@plugins/quests/the-grand-tree/people';

/** Who has an eye on the site. */
export const WORKMAN = 'rs:digsite_workman';
export const EXAMINER = 'rs:examiner';
export const EXPERT = 'rs:archaeological_expert';
export const GUIDE = 'rs:panning_guide';
export const DOUG = 'rs:doug_deeping';

/** npc_find(coord, digworkman1, 10, 0). */
const SEES_WITHIN = 10;

/** A workman near by has his say, without turning round for it (~chatnpcnoturn); where there is none, a line says as much, or two, a tick apart. */
export const workmanSays = async (player: Player, says: DialogueTree, ...lines: string[]): Promise<void> => {
    const workman = nearestTo(player.position, player, WORKMAN, SEES_WITHIN);
    if (workman) {
        await dialogue([player, { npc: workman, key: 'workman', minds: 'no' }], says);
    } else {
        for (const [nth, line] of lines.entries()) {
            if (nth) {
                await player.delayManager.applyDelay(1);
            }
            player.sendMessage(line);
        }
    }
};

export const ASKS_OF_TOOLS = `Can you tell me more about the tools an archaeologist uses?`;
/** The guide of the river, who has one more word on it than the expert. */
export const ASKS_WHO_KNOWS: DialogueTree = [
    player => [Mood.quiz, `Anything else?`],
    npc => [
        Mood.happy,
        `If you need something identified or are not sure about something, give it to Terry; he's the archaeological expert in the next room.`,
    ],
];
export const onTools = (more: DialogueTree = []): DialogueTree => [
    player => [Mood.quiz, ASKS_OF_TOOLS],
    npc => [
        Mood.happy,
        `Of course! Let's see now... Rock picks are for splitting rocks or scraping away soil; you can get one from a cupboard in the Education Centre.`,
    ],
    player => [Mood.quiz, `What about sample jars?`],
    npc => [
        Mood.happy,
        `I think you'll find them scattered about pretty much everywhere, but I know you can get one from a cupboard somewhere in the Education Centre, just like the rock pick!`,
    ],
    player => [Mood.quiz, `Okay, what about a specimen brush?`],
    npc => [
        Mood.sad,
        `We have a bit of a shortage of those at the moment. You could try borrowing one from a workman on the site... but I don't think they'd give it willingly.`,
    ],
    player => [Mood.shifty, `Sounds like I'll need to be sneaky to get one of those, then... Okay - trowel?`],
    npc => [Mood.happy, `Ahh... that you must earn by passing your exams! The examiner holds those.`],
    ...more,
    player => [Mood.neutral, `Ahh, ok thanks.`],
];
