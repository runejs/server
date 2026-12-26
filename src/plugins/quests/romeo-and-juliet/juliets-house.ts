import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { CADAVA_POTION, MESSAGE, Stage, carries, stageOf } from './stages';

/**
 * Juliet's father and cousin. 2009scape gives each one stage-blind talk that reads like a placeholder; the OSRS
 * transcripts' talk follows the quest (Draul noticing the message or the potion is in the wiki's trivia), so it is
 * theirs here, with moods chosen to fit (no source has any): the quest's own page from its beginning to its end, and
 * the two people's pages before and after it. The balcony and crypt cutscenes spawn their own.
 *
 * Where that transcript has two spaces between sentences they are one here: on the one box of it that a film shows, two stood for a new line
 * (romeo.ts, "Yes..yes!"), and which of these do is not known (CQ-100).
 *
 * UNVERIFIED (ST-6): their words are the OSRS transcripts' alone, for Lost City 377 has neither of them. A film of 2007 of either would settle it.
 */

/** Before the quest. */
const inMyHouse: DialogueTree = [
    draul => [
        Mood.angry,
        `What are you doing in my house...why the impertinence...the sheer cheek...how dare you violate my personal lodgings....`,
    ],
    player => [Mood.scared, `I..I was just looking around....`],
    draul => [
        Mood.angry,
        `Well get out! Get out....this is my house....and don't go near my daughter Juliet...she's grounded in her room to keep her away from that good for nothing Romeo.`,
    ],
    player => [Mood.sad, `Yes....sir....`],
];

const snooping: DialogueTree = [
    draul => [Mood.angry, `What are you doing here? Snooping around...`],
    options => [
        `I've come to see Juliet on Romeo's behalf.`,
        [
            player => [Mood.neutral, `I've come to see Juliet on Romeo's behalf.`],
            draul => [
                Mood.angry,
                `What...what...Romeo! Why that good for nothing swine...he's always trying to get the affections of my daughter..that soppy, half brained nincompoop won't ever have the heart of my daughter.`,
            ],
            draul => [Mood.neutral, `She deserves someone of character, wit and repose.`],
            player => [Mood.quiz, `What's so wrong about Romeo?`],
            draul => [
                Mood.angry,
                `Wrong! What's wrong with him...have you actually talked to him? He's nothing but a dim witted upperclass twit, totally useless.`,
            ],
            draul => [
                Mood.angry,
                `If he threw a stone at the ground, he'd probably miss! He's totally invisible when it's raining because he's so wet!`,
            ],
            draul => [Mood.angry, `If you started with what's right with him, you'd have much less to consider!`],
            player => [Mood.neutral, `Well, I admit, he's probably not the sharpest knife in the cutlery draw...`],
            draul => [
                Mood.angry,
                `Sharp? I've seen keener wit in root vegetables. Anyway, stop changing the subject. Get out of here and don't think you can sneak up those stairs to see Juliet, because I'll catch you and then you'll be for it!`,
            ],
            player => [Mood.sad, `That seems a bit harsh....`],
            draul => [Mood.angry, `Harsh but fair I think you'll find...now get OUT!`],
        ],
        `I've just come to have a chat with Juliet.`,
        [
            player => [Mood.neutral, `I've just come to have a chat with Juliet.`],
            draul => [Mood.angry, `What on earth about? I hope you're not in cahoots with that good for nothing Romeo!`],
            player => [Mood.shifty, `Err..no of course not....why would I be?`],
            draul => [
                Mood.angry,
                `He's been trying to wooo my daughter for an age. Up until now she's had the good sense to just ignore him. I just don't know what's gotten into her recently so that she would give him the time of day.`,
            ],
            player => [Mood.happy, `Well, love is mysterious! Perhaps one day someone may even learn to love you!`],
            draul => [Mood.angry, `What! Someone may fall in love with me...what are you trying to insinuate?`],
            player => [Mood.scared, `Err...Nothing....I guess I'd better be going now...`],
        ],
        `Oh...just looking around...`,
        [
            player => [Mood.neutral, `Oh...just looking around...`],
            draul => [
                Mood.angry,
                `Just looking around! This is MY house! You might have at least 'ASKED' to view my considerably well appointed abode...but no, you've just burst in with all the elegance of a Troll at a tea party.`,
            ],
            player => [Mood.neutral, `I can see that you're busy ranting so I'll just nip off and investigate a bit.`],
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
];

const groceries = (hasMessage: boolean): DialogueTree => [
    draul => [Mood.angry, `What are you doing in my house? Up to no good I shouldn't wonder!`],
    player => [Mood.happy, `Just a small chore for Juliet, you do have a lovely daughter in her sir.`],
    draul => [Mood.happy, `Oh...why, thank you...I've always tried to my best...`],
    draul => [
        Mood.angry,
        `...Hang on! Enough of that smiley talk. I have a daughter and I know what she's like. Don't even think of carrying on anything behind my back, I have the eyes of a hawk, nothing gets past me!`,
    ],
    ...(hasMessage
        ? ([
              text => `Sir Draul notices the message!`,
              draul => [
                  Mood.angry,
                  `Hey! What's that in your hands...looks like a message to me...with Juliet's barely legible scrawl on it...`,
              ],
              player => [Mood.neutral, `Yes, yes, that's probably why I can't read it!`],
              player => [Mood.shifty, `Sorry, I mean, that's right sir. I'm just popping to the shops to get some groceries for Juliet.`],
              player => [Mood.neutral, `Right, have to be off now...thanks...`],
              draul => [Mood.shock, `Groceries!`],
              draul => [Mood.angry, `Groceries!...at a time like this, does that girl know what she's putting me through!`],
          ] as DialogueTree)
        : []),
];

const keenSenses = (hasPotion: boolean): DialogueTree => [
    draul => [Mood.angry, `Hey , what are you doing here?`],
    player => [
        Mood.neutral,
        `Nothing much sir...I promise...I'm just an innocent friend of Juliet's...doing her a few favours...as a friend.`,
    ],
    draul => [Mood.angry, `Well, just make sure there's no funny business going on that's all I can say. Do you know why?`],
    player => [Mood.neutral, `I think I can guess sir...`],
    draul => [Mood.angry, `There's no need to guess! You can see it in my hawk like eyes, in my cat like ears and my dog like nose...`],
    player => [Mood.quiz, `Are you saying that you look like an animal sir?`],
    draul => [
        Mood.angry,
        `NO! Not look like an animal! I have the keen 'SENSES' of an animal and I don't miss a thing. Don't even think about trying anything!`,
    ],
    ...(hasPotion
        ? ([
              text => `Draul notices the potion!`,
              draul => [Mood.angry, `Hey! What's that in your hands? Looks like some sort of potion to me!`],
              player => [Mood.shifty, `Err...no! Nope! Not a potion! Some medicine...I have a terrible cough ...cough...cough....see?`],
              player => [
                  Mood.neutral,
                  `Except, I can't drink too much or else it makes me feel 'really' tired. One sip of this and the lights go out...I mean, I'm asleep in a minute.`,
              ],
              draul => [Mood.shock, `Sleep!`],
              draul => [
                  Mood.angry,
                  `Sleep...! How can you even think of such a thing at a time like this? And I hope you have no intentions of sleeping in my house!`,
              ],
              draul => [Mood.angry, `You'll get a bill for rent if I catch you dozing off around here!`],
          ] as DialogueTree)
        : []),
];

export const talkToDraul: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    let tree: DialogueTree;
    if (stage === 'complete') {
        tree = [draul => [Mood.angry, `I suppose you're quite pleased with yourself now...`]];
    } else if (stage === Stage.notStarted) {
        tree = inMyHouse;
    } else if (stage === Stage.julietCrypt) {
        tree = [
            draul => [
                Mood.sad,
                `My poor Juliet....she's dead...dead! I shouldn't have been so hard on her...she was my lovely daughter. Booo hoooo hooooo!`,
            ],
        ];
    } else if (stage === Stage.spokenApothecary) {
        tree = keenSenses(carries(player, CADAVA_POTION));
    } else if (stage >= Stage.passedMessage) {
        tree = [
            draul => [
                Mood.angry,
                `Do you live here? If so, how's about a couple of hundred gold towards the rent eh? Pay your share I say...you don't want to be like that freeloading Romeo!`,
            ],
        ];
    } else if (stage === Stage.spokenJuliet) {
        tree = groceries(carries(player, MESSAGE));
    } else {
        tree = snooping;
    }
    dialogue([player, { npc, key: 'draul' }], tree);
};

/** Who she is, to one who has not heard of the plan. */
const dashingRomeo: DialogueTree = [
    phillipa => [
        Mood.neutral,
        `Hi, I'm Phillipa, Juliet's cousin. I like to keep an eye on her, make sure that dashing young Romeo doesn't just steal her away under our plain old noses!`,
    ],
    phillipa => [Mood.neutral, `He'd do it, you know - he's ever so dashing, and cavalier, in a wet blanket sort of way.`],
];

export const talkToPhillipa: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    let tree: DialogueTree;
    if (stage === 'complete') {
        tree = [
            phillipa => [
                Mood.neutral,
                `Hello, I seem to be getting on really well with that dashing lovely dovely, Romeo. Pity about poor Juliet - she missed out there I reckon!`,
            ],
        ];
    } else if (stage === Stage.notStarted) {
        tree = [
            player => [Mood.neutral, `Hello, who are you?`],
            ...dashingRomeo,
            player => [Mood.neutral, `Romeo? Where would I find him then?`],
            phillipa => [
                Mood.neutral,
                `Well, that's a good question! Who knows where his head's at most of the time? In the clouds, most likely!`,
            ],
            phillipa => [
                Mood.neutral,
                `But he's probably chasing the ladies who frequent Varrock market. He does like a bit of kiss chase, so I've heard!`,
            ],
        ];
    } else if (stage === Stage.julietCrypt) {
        tree = [
            phillipa => [Mood.happy, `Oh, hello again! How was I - do you think I was convincing?`],
            player => [Mood.happy, `Oh, yes, totally!`],
            phillipa => [
                Mood.happy,
                `Ohhh good! I do hope Juliet will be pleased as well! That dashing young Romeo must be beside himself with excitement! Have you told him the good news yet?`,
            ],
            player => [Mood.neutral, `Not yet, but soon!`],
            phillipa => [Mood.happy, `Good, good - you lucky thing, I can't wait to see the look on his face!`],
        ];
    } else if (stage >= Stage.spokenJuliet) {
        tree = [
            phillipa => [
                Mood.happy,
                `Oh, hello. Juliet has told me what you're doing for her and Romeo, and I have to say I'm very grateful to you. Juliet deserves a bit of happiness in her life.`,
            ],
            phillipa => [
                Mood.happy,
                `And I'm sure Romeo is just the sort of jester to make her laugh out loud - hysterically you might say.`,
            ],
            phillipa => [Mood.laugh, `He always brings a tear to my eyes - tears of happiness at his foolish antics!`],
            player => [Mood.happy, `Oh, thanks. I like to do my cupid bit.`],
        ];
    } else {
        tree = [player => [Mood.neutral, `Hello.`], ...dashingRomeo];
    }
    dialogue([player, { npc, key: 'phillipa' }], tree);
};
