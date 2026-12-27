import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, Stage, begins, isDone, stageOf } from './stages';

/**
 * Brother Kojo in the Clock Tower: Lost City 377's brother_kojo.rs2 and quest_cog.rs2. OSRS's transcript has the same lines but for a few
 * words. Whoever comes for his watch, for a clue, is heard first (treasure-trails/tools.plugin.ts).
 */
export const KOJO = 'rs:brother_kojo';

const asks = (player: Player): DialogueTree => [
    options => [
        `OK old monk, what can I do?`,
        [
            player => [Mood.neutral, `OK old monk, what can I do?`],
            kojo => [
                Mood.shock,
                `Oh, thank you kind ${player.appearance.gender === 0 ? 'sir' : 'madam'}! In the cellar below, you'll find four cogs. They're too heavy for me, but you should be able to carry them one at a time.`,
            ],
            kojo => [
                Mood.confused,
                `I know one goes on each floor... but I can't exactly remember which goes where specifically. Oh well, I'm sure you can figure it out fairly easily.`,
            ],
            player => [Mood.neutral, `Well, I'll do my best.`],
            execute(() => begins(player)),
            kojo => [Mood.happy, `Thank you again! And remember to be careful, the cellar is full of strange beasts!`],
        ],
        `How much reward are we talking?`,
        [
            player => [Mood.neutral, `So... how much reward are we talking then?`],
            kojo => [
                Mood.neutral,
                `Well, I'm only a monk so I'm not exactly rich, but I assure you I will give you a fair reward for the time spent assisting me in repairing the clock.`,
            ],
            leadTo(() => asks(player)),
        ],
        `Not now old monk.`,
        [player => [Mood.neutral, `Not now old monk.`], kojo => [Mood.sad, `OK then. Come back and let me know if you change your mind.`]],
    ],
];

const meets = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello monk.`],
    kojo => [Mood.quiz, `Hello adventurer. My name is Brother Kojo. Do you happen to know the time?`],
    player => [Mood.sad, `No, sorry, I don't`],
    kojo => [
        Mood.neutral,
        `Exactly! This clock tower has recently broken down, and without it nobody can tell the correct time. I must fix it before the town people become too angry!`,
    ],
    kojo => [Mood.quiz, `I don't suppose you could assist me in the repairs? I'll pay you for your help.`],
    leadTo(() => asks(player)),
];

const looksForCogs: DialogueTree = [
    player => [Mood.neutral, `Hello again.`],
    kojo => [
        Mood.neutral,
        `Oh hello, are you having trouble? The cogs are in the four rooms below us. Place one cog on a pole on each of the four tower levels.`,
    ],
    player => [Mood.neutral, `Right, gotcha. I'll do that then.`],
];
const placedOne: DialogueTree = [
    player => [Mood.neutral, `I've placed a cog!`],
    kojo => [Mood.neutral, `That's great. Come see me when you've done the other three.`],
];
const placedTwo: DialogueTree = [player => [Mood.neutral, `Two down!`], kojo => [Mood.neutral, `Two to go.`]];
const placedThree: DialogueTree = [kojo => [Mood.neutral, `One left.`]];
const placedAll: DialogueTree = [
    player => [Mood.neutral, `I have replaced all the cogs!`],
    kojo => [Mood.happy, `Really..? Wait, listen! Well done, well done! Yes yes yes, you've done it! You ARE clever!`],
    kojo => [
        Mood.happy,
        `The townsfolk will all be able to know the correct time now! Thank you so much for all of your help! And as promised, here is your reward!`,
    ],
];
const afterwards: DialogueTree = [
    player => [Mood.neutral, `Hello again Brother Kojo.`],
    kojo => [Mood.happy, `Oh hello there traveller. You've done a grand job with the clock. It's just like new.`],
];

export const talkToKojo = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'kojo' }], tree);
    switch (stageOf(player)) {
        case Stage.notStarted:
            await talks(meets(player));
            break;
        case Stage.looksForCogs:
            await talks(looksForCogs);
            break;
        case Stage.placedOne:
            await talks(placedOne);
            break;
        case Stage.placedTwo:
            await talks(placedTwo);
            break;
        case Stage.placedThree:
            await talks(placedThree);
            break;
        case Stage.placedAll:
            if ((await talks(placedAll)) && !isDone(player)) {
                player.setQuestProgress(QUEST_ID, 'complete');
            }
            break;
        default:
            await talks(afterwards);
    }
};
