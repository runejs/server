import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Austri and Vestri, who keep the dwarves' way under White Wolf Mountain, to somebody who has not begun the Fishing Contest: OSRS's
 * Transcript:Austri and Transcript:Vestri, which are alike. How they are won over is Lost City 377's (mountain_dwarf.rs2), as OSRS has
 * its own "Start the quest?" there; the last question, whether one can fish, is the quest's. The contest's own people are not here:
 * nobody gets to them without its pass.
 *
 * UNVERIFIED (MF-186): that OSRS's words are of 2006. 377's script has fewer, and none of a brother, though Vestri is among its people with a
 * number of 2005 or later. And the faces: 377's where it has the line. A film of 2006 of either dwarf would settle them.
 */
const grumpy: DialogueTree = [player => [Mood.angry, `You're a grumpy little man aren't you?`], npc => [Mood.angry, `Don't you know it.`]];

const asks: DialogueTree = [
    options => [
        `I was wondering what was down those stairs?`,
        [
            player => [Mood.neutral, `I was just wondering what was down those stairs?`],
            npc => [Mood.angry, `You can't go down there!`],
            options => [
                `I didn't want to anyway.`,
                [
                    player => [Mood.neutral, `I didn't want to anyway.`],
                    npc => [Mood.neutral, `Good. Because you can't.`],
                    player => [Mood.neutral, `Because I don't want to.`],
                    npc => [Mood.neutral, `Because you can't. So that's fine.`],
                    player => [Mood.neutral, `Yes, it is.`],
                    npc => [Mood.neutral, `Yes. Fine.`],
                    player => [Mood.neutral, `Absolutely.`],
                    npc => [Mood.neutral, `Well then.`],
                    leadTo(() => asks),
                ],
                `Why not?`,
                [
                    player => [Mood.neutral, `Why not?`],
                    npc => [
                        Mood.neutral,
                        `This is the home of the Mountain Dwarves. How would you like it if I wanted to take a shortcut through your home?`,
                    ],
                    leadTo(() => shortcut),
                ],
                `I'm bigger than you. Let me by.`,
                [
                    player => [Mood.angry, `I'm bigger than you. Let me by!`],
                    player => [Mood.angry, `...stumpy.`],
                    npc => [Mood.angry, `Go away! You're not going to bully your way in HERE!`],
                    leadTo(() => asks),
                ],
            ],
        ],
        `I was just stopping to say hello!`,
        [player => [Mood.neutral, `I was just stopping to say hello!`], npc => [Mood.neutral, `Hello then.`], leadTo(() => asks)],
        `Do you have a brother?`,
        [
            player => [Mood.neutral, `Do you have a brother?`],
            npc => [Mood.angry, `What if I do! It's no business of yours.`],
            leadTo(() => asks),
        ],
    ],
];

const shortcut: DialogueTree = [
    options => [
        `Ooh... is this a shortcut to somewhere?`,
        [
            player => [Mood.happy, `Ooh... is this a shortcut to somewhere?`],
            npc => [
                Mood.neutral,
                `Well, it is a lot easier to go this way to get past White Wolf Mountain than through those wolf filled passes.`,
            ],
        ],
        `Oh, sorry, I hadn't realised it was private.`,
        [player => [Mood.neutral, `Oh, sorry, I hadn't realised it was private.`], npc => [Mood.neutral, `Well, it is.`]],
        `If you were my friend I wouldn't mind it.`,
        [
            player => [Mood.happy, `If you were my friend I wouldn't mind.`],
            npc => [Mood.neutral, `Yes, but I don't even know you.`],
            options => [
                `Well, let's be friends!`,
                [
                    player => [Mood.happy, `Well, let's be friends!`],
                    npc => [Mood.neutral, `I don't make friends easily. People need to earn my trust first.`],
                    options => [
                        `And how am I meant to do that?`,
                        [
                            player => [Mood.confused, `And how am I meant to do that?`],
                            npc => [Mood.neutral, `My, we are the persistent one aren't we?`],
                            npc => [
                                Mood.neutral,
                                `Well, there's a certain gold artefact we're after. We dwarves are big fans of gold! This artefact is the first prize at the Hemenster fishing competition.`,
                            ],
                            npc => [Mood.happy, `Fortunately we have acquired a pass to enter that competition...`],
                            npc => [Mood.sad, `Unfortunately Dwarves don't make good fishermen.`],
                        ],
                        `You're a grumpy little man aren't you?`,
                        grumpy,
                    ],
                ],
                `You're a grumpy little man aren't you?`,
                grumpy,
            ],
        ],
    ],
];

export default {
    pluginId: 'rs:before_the_fishing_contest',
    hooks: [plainTalk(['rs:austri', 'rs:vestri'], [npc => [Mood.angry, `Hmmph. What do you want?`], leadTo(() => asks)])],
} satisfies ContentPlugin;
