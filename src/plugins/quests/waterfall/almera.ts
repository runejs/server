import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, reach, stageOf } from './stages';

/** Almera by the falls, whose boy is after a treasure: almera.rs2, word for word as on the film of 18 March 2007. */
const notStarted = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    almera => [Mood.neutral, `Ah, hello there.\nNice to see an outsider for a change.\nAre you busy? I have a problem.`],
    options => [
        `I'm afraid I'm in a rush.`,
        [player => [Mood.neutral, `I'm afraid I'm in a rush.`], almera => [Mood.confused, `Oh okay, never mind.`]],
        `How can I help?`,
        [
            player => [Mood.neutral, `How can I help?`],
            almera => [
                Mood.confused,
                `It's my son Hudon, he's always getting into trouble.\nThe boy's convinced there's hidden treasure in the river\nand I'm a bit worried about his safety,\nthe poor lad can't even swim.`,
            ],
            player => [Mood.confused, `I could go and take a look for you if you like?`],
            execute(() => reach(player, Stage.started)),
            almera => [
                Mood.happy,
                `Would you? You are kind.\nYou can use the small raft out back if you wish,\ndo be careful, the current down stream is very strong.`,
            ],
        ],
    ],
];

const BY_STAGE: Record<number, DialogueTree> = {
    [Stage.started]: [
        player => [Mood.happy, `Hello Almera.`],
        almera => [Mood.neutral, `Hello brave adventurer,\nhave you seen my boy yet?`],
        player => [Mood.confused, `I'm afraid not, but I'm sure he hasn't gone far.`],
        almera => [Mood.confused, `I do hope so,\nyou can't be too careful these days.`],
    ],
    [Stage.spokenToHudon]: [
        player => [Mood.happy, `Hello again.`],
        almera => [Mood.happy, `Well hello, you're still around then.`],
        player => [Mood.confused, `I saw Hudon by the river but he refused to come back with me.`],
        almera => [
            Mood.neutral,
            `Yes he told me, the foolish lad came in drenched to the bone, he had fallen into the waterfall, lucky he wasn't killed! Now he can spend the rest of the summer in his room.`,
        ],
        player => [Mood.happy, `Any ideas on what I could do while I'm here?`],
        almera => [Mood.neutral, `Why don't you visit the tourist centre south of the waterfall?`],
    ],
    [Stage.readBook]: [
        player => [Mood.happy, `Hello again Almera.`],
        almera => [Mood.happy, `Well hello again brave adventurer,\nare you enjoying the tranquil scenery of these parts?`],
        player => [Mood.happy, `Yes, very relaxing.`],
        almera => [
            Mood.neutral,
            `Well I'm glad to hear it The authorities wanted to dig up this whole area for a mine, but the few locals who lived here wouldn't budge and they gave up.`,
        ],
        player => [Mood.happy, `Good for you.`],
        almera => [Mood.happy, `Good for all of us!`],
    ],
};

// UNVERIFIED (CQ-106): that she says it with the ground raised too. Lost City has no word of hers for that stage
const later: DialogueTree = [
    player => [Mood.happy, `Hello Almera.`],
    almera => [Mood.happy, `Hello adventurer, how's your treasure hunt going?`],
    player => [Mood.neutral, `Oh, I'm just sight seeing.`],
    almera => [
        Mood.neutral,
        `No adventurer stays here this long just to sight see.\nBut your business is yours alone,\nif you need to use the raft go ahead.\nBut please try not crash it this time!`,
    ],
    player => [Mood.happy, `Thanks Almera.`],
];

export const talkToAlmera: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    await dialogue([player, { npc, key: 'almera' }], stage === Stage.notStarted ? notStarted(player) : (BY_STAGE[stage] ?? later));
};
