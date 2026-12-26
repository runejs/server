import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { FULL_CAGE, Stage, carries, hasCaught, reach, stageOf } from './stages';

/**
 * The seers of Seers' Village, any of whom finds the scorpions in a mirror: seer.rs2, the first of them on the film (6:53 to 7:19). What they
 * say to everybody else is the OSRS wiki's too (Transcript:Seer, rev 15238746).
 */
const MIRROR = ['The seer produces a small mirror', 'The seer gazes into the mirror', 'The seer smoothes his hair with his hand'];

const MANY_GREETINGS: (string | DialogueTree)[] = [
    `Many greetings.`,
    [
        player => [Mood.happy, `Many greetings.`],
        seer => [Mood.happy, `Remember, whenever you set out to do something, something else must be done first.`],
    ],
];
const KNOWLEDGE_AND_POWER: (string | DialogueTree)[] = [
    `I seek knowledge and power!`,
    [
        player => [Mood.neutral, `I seek knowledge and power!`],
        seer => [Mood.neutral, `Knowledge comes from experience, power comes from battleaxes.`],
    ],
];

const LAST_SCORPION: DialogueTree = [
    seer => [
        Mood.confused,
        `It seems to be in some sort of upstairs room.\nThere seems to be some sort of brown clothing lying on a table.`,
    ],
];

export const talkToSeer: npcInteractionActionHandler = async ({ player, npc }) => {
    const both = [player, { npc, key: 'seer' }];
    const stage = stageOf(player);
    let looks = false;
    const intoTheGlass: DialogueTree = [seer => [Mood.neutral, `Let me look into my looking glass.`], execute(() => (looks = true))];

    const isUnderWay = stage === Stage.toldOfFirst || stage === Stage.toldOfAll;
    if (isUnderWay && !carries(player, FULL_CAGE) && hasCaught(player, 'A')) {
        await dialogue(
            both,
            hasCaught(player, 'B')
                ? [
                      player => [Mood.happy, `I've retrieved the second scorpion.`],
                      seer => [Mood.neutral, `That's lucky because I've got some information on the last scorpion for you.`],
                      ...LAST_SCORPION,
                  ]
                : [
                      player => [Mood.happy, `Hi, I've retrieved the scorpion from near the spiders.`],
                      seer => [
                          Mood.confused,
                          `Well, I've checked my looking glass.\nThere seems to be a kharid scorpion in a little village in the east,\nsurrounded by lots of uncivilised-looking warriors.\nSome kind of merchant there seems to have picked it up.`,
                      ],
                      seer => [Mood.confused, `That's all I can tell you about that scorpion.`],
                      execute(() => reach(player, Stage.toldOfAll)),
                      player => [Mood.happy, `Any more scorpions?`],
                      seer => [Mood.neutral, `It's good that you should ask.\nI have information on the last scorpion for you.`],
                      ...LAST_SCORPION,
                  ],
        );
        return;
    }

    let choices = [...MANY_GREETINGS, ...KNOWLEDGE_AND_POWER];
    if (stage === Stage.started) {
        choices = [
            `I need to locate some scorpions.`,
            [
                player => [Mood.neutral, `I need to locate some scorpions.`],
                seer => [Mood.happy, `Well you have come to the right place.\nI am a master of animal detection.`],
                seer => [Mood.quiz, `Do you need to locate any particular scorpion?\nScorpions are a creature somewhat in abundance.`],
                player => [Mood.neutral, `I'm looking for some lesser Kharid scorpions.\nThey belong to Thormac the Sorcerer.`],
                ...intoTheGlass,
            ],
            `Your friend Thormac sent me to speak to you.`,
            [
                player => [Mood.happy, `Your friend Thormac sent me to speak to you.`],
                seer => [Mood.quiz, `What does the old fellow want?`],
                player => [Mood.sad, `He's lost his valuable lesser Kharid scorpions.`],
                seer => [Mood.happy, `Well you have come to the right place.\nI am a master of animal detection.`],
                ...intoTheGlass,
            ],
            ...KNOWLEDGE_AND_POWER,
        ];
    } else if (stage === Stage.toldOfFirst && !carries(player, FULL_CAGE)) {
        choices = [
            `Where did you say that scorpion was again?`,
            [player => [Mood.quiz, `Where did you say that scorpion was again?`], ...intoTheGlass],
            ...KNOWLEDGE_AND_POWER,
        ];
    }
    await dialogue(both, [seer => [Mood.happy, `Many greetings.`], options => choices as [string, DialogueTree]]);
    if (!looks) {
        return;
    }
    for (const line of MIRROR) {
        player.sendMessage(line);
        if (!(await waitsThere(player, 3))) {
            return;
        }
    }
    await dialogue(both, [
        seer => [
            Mood.confused,
            `I can see a scorpion that you seek.\nIt would appear to be near some nasty spiders.\nI can see two coffins there as well.`,
        ],
        execute(() => reach(player, Stage.toldOfFirst)),
        seer => [Mood.confused, `The scorpion seems to be going through some crack in the wall. It's gone into some sort of secret room.`],
        seer => [Mood.neutral, `Well see if you can find that scorpion then, and I'll try and get you some information on the others.`],
    ]);
};
