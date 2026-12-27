import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Exam Centre's people and the students of the Dig Site, to somebody who has not begun its quest: Lost City 377's scripts of quest_itexam. OSRS's
 * examiner says the same up to the exam, which is the quest's to offer. The panning guide is not here: a cup of tea opens the panning, which is the quest's.
 *
 * UNVERIFIED (MF-186): that the students and the expert were left as they were when the quest was gone over between 377 and our cache (its map has the
 * new centre). OSRS's transcripts do not have what they say before it. A film of late 2006 would settle it.
 */
const TOOLS = `Can you tell me more about the tools an archaeologist uses?`;
const DIG = `Can you tell me anything about the digsite?`;

const tools: DialogueTree = [
    player => [Mood.quiz, TOOLS],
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
    player => [Mood.neutral, `Ahh, ok thanks.`],
];

export default {
    pluginId: 'rs:before_the_dig_site',
    hooks: [
        plainTalk('rs:examiner', [
            player => [Mood.neutral, `Hello.`],
            npc => [
                Mood.neutral,
                `Ah hello there! I am the resident lecturer on antiquities and artefacts. I also set the Earth Sciences exams.`,
            ],
            player => [Mood.neutral, `Earth Sciences?`],
            npc => [
                Mood.neutral,
                `That is right dear, the world of RuneScape holds many wonders beneath its surface. Students come to me to take exams so that they may join in on the archeological dig going on just north of here.`,
            ],
            player => [Mood.neutral, `So if they don't pass the exams they can't dig at all?`],
            npc => [
                Mood.neutral,
                `That's right! We have to make sure that students know enough to be able to dig safely and not damage the artefacts.`,
            ],
        ]),
        plainTalk('rs:archaeological_expert', [
            player => [Mood.happy, `Hello. Who are you?`],
            npc => [Mood.happy, `Good day to you. My name is Terry Balando; I am an expert on digsite finds.`],
            npc => [
                Mood.happy,
                `I am employed by the museum in Varrock to oversee all finds at this digsite. Anything you find must be reported to me.`,
            ],
            player => [Mood.happy, `Oh, ok. If I find anything of interest I will bring it here.`],
            npc => [Mood.happy, `Can I help you at all?`],
            options => [
                `I have something I need checking out.`,
                [
                    player => [Mood.neutral, `I have something I need checking out.`],
                    npc => [Mood.happy, `Okay, give it to me and I'll have a look for you.`],
                ],
                `No thanks.`,
                [player => [Mood.happy, `No thanks.`], npc => [Mood.neutral, `Good, let me know if you find anything unusual.`]],
                DIG,
                [
                    player => [Mood.neutral, DIG],
                    npc => [
                        Mood.neutral,
                        `Yes, indeed; I am studying the lives of the settlers. During the end of the third age there used to be a great city at the site.`,
                    ],
                    npc => [
                        Mood.neutral,
                        `Its inhabitants were humans, supporters of the god Saradomin. It's not recorded what happened to the community here.`,
                    ],
                    npc => [Mood.neutral, `I suspect nobody has lived here for over a millennium!`],
                    options => [TOOLS, [leadTo(() => tools)], `Thank you!`, [player => [Mood.neutral, `Thank you!`]]],
                ],
                TOOLS,
                [leadTo(() => tools)],
            ],
        ]),
        plainTalk('rs:student', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.happy, `Oh, hi. I'm studying hard for an exam.`],
            player => [Mood.neutral, `What exam is that?`],
            npc => [Mood.neutral, `It's the Earth Sciences exam.`],
            player => [Mood.confused, `Interesting....`],
        ]),
        plainTalk('rs:student:616', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.happy, `Hello there; as you can see I am a student.`],
            player => [Mood.quiz, `What are you doing here?`],
            npc => [Mood.happy, `Oh, I'm studying for the Earth Sciences exam.`],
            player => [Mood.confused, `Interesting... Perhaps I should study it as well.`],
        ]),
        plainTalk('rs:student:617', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.happy, `Hi there. I'm studying for the Earth Sciences exam.`],
            player => [Mood.happy, `Interesting... This exam seems to be a popular one!`],
        ]),
    ],
} satisfies ContentPlugin;
