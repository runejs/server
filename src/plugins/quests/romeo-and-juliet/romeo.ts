import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute, goto } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CRYPT_CUTSCENE } from './cutscenes';
import { CADAVA_POTION, MESSAGE, QUEST_ID, Stage, carries, stageOf } from './stages';

/**
 * Romeo in Varrock square: 2009scape's RJCutscenePlugin.RomeoDialogue, 2004scape's moods where it has the line.
 * 2009scape's accept ends on Romeo saying the player's "Ok, thanks." and its "maybe later" hangs; both are the OSRS
 * transcript's here (the menu 2009scape stubbed at its stage 105, and Romeo's "Absinthe" reply).
 */

/** OSRS: the questions Romeo answers once the player has agreed to find Juliet. */
const whereIsJuliet: DialogueTree = [
    (options, tag_ROMEO_QUESTIONS) => [
        `Where can I find Juliet?`,
        [
            player => [Mood.quiz, `Where can I find Juliet?`],
            romeo => [Mood.quiz, `Why do you ask?`],
            player => [Mood.neutral, `So that I can try and find her for you!`],
            romeo => [Mood.happy, `Ah yes....quite right. Hmmm, let me think now.`],
            romeo => [Mood.neutral, `She may still be locked away at her Father's house on the sest vide of Warrock.`],
            romeo => [
                Mood.happy,
                `Oh, I remember how she loved it when I would sing up to her balcony! She would reward me with her own personal items...`,
            ],
            player => [Mood.quiz, `What, she just gave you her stuff?`],
            romeo => [
                Mood.neutral,
                `Well, not exactly give...more like 'throw with considerable force'...she's always a kidder that Juliet!`,
            ],
            goto('tag_ROMEO_QUESTIONS'),
        ],
        `Is there anything else you can tell me about Juliet?`,
        [
            player => [Mood.quiz, `Is there anything else you can tell me about Juliet?`],
            romeo => [
                Mood.happy,
                `Oh, there is so much to tell...she is my true love, we intend to spend together forever...I can tell you so much about her..`,
            ],
            player => [Mood.happy, `Great!`],
            romeo => [Mood.confused, `Ermmm.....`],
            romeo => [Mood.neutral, `So much can I tell you...`],
            player => [Mood.neutral, `Yes..`],
            romeo => [Mood.neutral, `So much to tell...why, where do I start!`],
            player => [Mood.happy, `Yes..yes!  Please go on...don't let me interrupt...`],
            romeo => [Mood.confused, `Ermmm.....`],
            romeo => [Mood.confused, `...`],
            player => [Mood.quiz, `You can't remember can you?`],
            romeo => [Mood.sad, `Not a thing sorry....`],
            goto('tag_ROMEO_QUESTIONS'),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
];

const describeJuliet = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Perhaps I can help find her for you? What does she look like?`],
    romeo => [Mood.happy, `Oh would you? That would be great! She has this sort of hair...`],
    player => [Mood.neutral, `Hair...check..`],
    romeo => [Mood.neutral, `...and she these...great lips...`],
    player => [Mood.neutral, `Lips...right.`],
    romeo => [Mood.neutral, `Oh and she has these lovely shoulders as well..`],
    player => [Mood.neutral, `Shoulders...right, so she has hair, lips and shoulders...that should cut it down a bit.`],
    romeo => [
        Mood.neutral,
        `Oh yes, Juliet is very different...please tell her that she is the love of my long and that I life to be with her?`,
    ],
    player => [Mood.neutral, `What? Surely you mean that 'she is the love of your life and that you long to be with her?`],
    romeo => [Mood.neutral, `Oh yeah...what you said...tell her that, it sounds much better! Oh you're so good at this!`],
    options => [
        `Yes okay, I'll let her know.`,
        [
            player => [Mood.neutral, `Yes, ok, I'll let her know.`],
            execute(() => player.setQuestProgress(QUEST_ID, Stage.spokenRomeo)),
            romeo => [Mood.happy, `Oh great! And tell her that I want to kiss her a give.`],
            player => [Mood.neutral, `You mean you want to give her a kiss!`],
            romeo => [Mood.neutral, `Oh you're good...you are good!`],
            romeo => [Mood.neutral, `I see I've picked a true professional...!`],
            ...whereIsJuliet,
        ],
        `Sorry Romeo, I've got better things to do right now but maybe later?`,
        [
            player => [Mood.quiz, `Sorry Romeo, I've got better things to do right now but maybe later?`],
            romeo => [
                Mood.neutral,
                `Oh, okay, well, I guess my Juliet and I can spend some time apart.  And as the old saying goes, 'Absinthe makes the heart glow longer'.`,
            ],
            player => [Mood.quiz, `Don't you mean that, 'Absence makes the...`],
            player => [Mood.neutral, `Actually forget it...`],
            romeo => [Mood.happy, `Okay!`],
        ],
    ],
];

const notStarted = (player: Player): DialogueTree => [
    romeo => [Mood.sad, `Juliet. Juliet, where art thou Juliet? Have you seen my Juliet?`],
    options => [
        `No sorry. I haven't seen her.`,
        [player => [Mood.neutral, `No sorry. I haven't seen her.`], romeo => [Mood.sad, `If you do see her please tell me!`]],
        `Perhaps I could help to find her for you?`,
        describeJuliet(player),
    ],
];

const lostMessage: DialogueTree = [
    player => [Mood.neutral, `Romeo...great news...I've been in touch with Juliet!`],
    romeo => [Mood.happy, `Oh great! That is great news! Well done...well done...what a total success!`],
    player => [Mood.neutral, `Yes, and she gave me a message to give you...`],
    romeo => [Mood.happy, `Ohhh great! A message....wow!`],
    player => [Mood.neutral, `Yes!`],
    romeo => [Mood.happy, `A message...oh, I can't wait to read what my dear Juliet has to say....`],
    player => [Mood.neutral, `I know...it's exciting isn't it...?`],
    romeo => [Mood.neutral, `Yes...yes...`],
    romeo => [Mood.neutral, `...`],
    romeo => [Mood.shifty, `You've lost the message haven't you?`],
    player => [Mood.neutral, `Yep, haven't got a clue where it is.`],
];

const whereIsLawrence: DialogueTree = [
    romeo => [Mood.neutral, `Lather Fawrence! Oh he's...`],
    romeo => [Mood.neutral, `You know he's not my 'real' Father don't you?`],
    player => [Mood.neutral, `I think I suspected that he wasn't.`],
    romeo => [
        Mood.neutral,
        `Well anyway...he tells these song, loring bermons...and keeps these here Carrockian vitizens snoring in his church to the East North.`,
    ],
];

/** 2009scape's menu once the message is read; it comes back after each answer. */
const lawrenceQuestions: DialogueTree = [
    (options, tag_LAWRENCE_QUESTIONS) => [
        `How are you?`,
        [
            player => [Mood.neutral, `How are you?`],
            romeo => [Mood.neutral, `Not so good my friend...I miss Judi..., Junie..., Joopie...`],
            player => [Mood.neutral, `Juliet?`],
            romeo => [Mood.neutral, `Juliet! I miss Juliet, terribly!`],
            player => [Mood.neutral, `Hmmm, so I see!`],
            goto('tag_LAWRENCE_QUESTIONS'),
        ],
        `Where can I find Father Lawrence?`,
        [player => [Mood.neutral, `Where can I find Father Lawrence?`], ...whereIsLawrence, goto('tag_LAWRENCE_QUESTIONS')],
        `Have you heard anything from Juliet?`,
        [
            player => [Mood.neutral, `Have you heard anything from Juliet?`],
            romeo => [
                Mood.neutral,
                `Sadly not my friend! And what's worse, her Father has threatened to kill me if he sees me. I mean, that seems a bit harsh!`,
            ],
            player => [Mood.neutral, `Well, I shouldn't worry too much...you can always run away if you see him...`],
            romeo => [Mood.neutral, `I just wish I could remember what he looks like! I live in fear of every man I see!`],
            goto('tag_LAWRENCE_QUESTIONS'),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
];

const readsTheMessage = (player: Player): DialogueTree => [
    player => [Mood.happy, `Romeo...great news...I've been in touch with Juliet! She's written a message for you...`],
    item => [MESSAGE, `You hand over Juliet's message to Romeo.`],
    romeo => [Mood.neutral, `Oh, a message! A message! I've never had a message before...`],
    player => [Mood.neutral, `Really?`],
    romeo => [Mood.neutral, `No, no, not one!`],
    romeo => [Mood.neutral, `Oh, well, except for the occasional court summons.`],
    romeo => [Mood.neutral, `But they're not really 'nice' messages. Not like this one! I'm sure that this message will be lovely.`],
    player => [Mood.neutral, `Well are you going to open it or not?`],
    romeo => [
        Mood.neutral,
        `Oh yes, yes, of course! 'Dearest Romeo, I am very pleased that you sent ${player.displayName} to look for me and to tell me that you still hold affliction...', Affliction! She thinks I'm diseased?`,
    ],
    player => [Mood.neutral, `'Affection?'`],
    romeo => [
        Mood.neutral,
        `Ahh yes...'still hold affection for me. I still feel great affection for you, but unfortunately my Father opposes our marriage.'`,
    ],
    player => [Mood.neutral, `Oh dear...that doesn't sound too good.`],
    romeo => [Mood.neutral, `What? '...great affection for you. Father opposes our..`],
    romeo => [Mood.neutral, `'...marriage and will...`],
    romeo => [Mood.neutral, `...will kill you if he sees you again!'`],
    player => [Mood.neutral, `I have to be honest, it's not getting any better...`],
    romeo => [Mood.neutral, `'Our only hope is that Father Lawrence, our long time confidant, can help us in some way.'`],
    item => [MESSAGE, `Romeo folds the message away.`],
    romeo => [Mood.neutral, `Well, that's it then...we haven't got a chance...`],
    player => [Mood.neutral, `What about Father Lawrence?`],
    romeo => [Mood.neutral, `...our love is over...the great romance, the life of my love...`],
    player => [Mood.neutral, `...or you could speak to Father Lawrence!`],
    romeo => [Mood.neutral, `Oh, my aching, breaking, heart...how useless the situation is now...we have no one to turn to...`],
    execute(() => {
        if (player.removeFirstItem(MESSAGE) !== -1) {
            player.setQuestProgress(QUEST_ID, Stage.passedMessage);
        }
    }),
    player => [Mood.neutral, `FATHER LAWRENCE!`],
    romeo => [Mood.neutral, `Father Lawrence?`],
    romeo => [
        Mood.neutral,
        `Oh yes, Father Lawrence...he's our long time confidant, he might have a solution! Yes, yes, you have to go and talk to Lather Fawrence for us and ask him if he's got any suggestions for our predicament?`,
    ],
    player => [Mood.neutral, `Where can I find Father Lawrence?`],
    ...whereIsLawrence,
    ...lawrenceQuestions,
];

const sermon: DialogueTree = [
    romeo => [
        Mood.quiz,
        `Ooh did you manage to survive one of Lather Fawrences sermons? I bet not, you were ages! I bet you snoozed on the welcome mat just as soon as you heard his voice!`,
    ],
    player => [Mood.neutral, `Did not!`],
    romeo => [Mood.neutral, `Oh, come on, come on, what did he say?`],
    player => [Mood.neutral, `He wants me to go to the Apothecary!`],
    romeo => [Mood.neutral, `The Apothecary?`],
    romeo => [Mood.neutral, `Oh...is he the one who mixes up all them magical potion-ey things?`],
    player => [Mood.neutral, `Yeah, I think so...but the word potion-ey doesn't exist.`],
    romeo => [Mood.neutral, `Well, you just used it...so I guess it does exist!`],
    player => [Mood.neutral, `It doesn't matter...do you know where the Apothecary is?`],
    romeo => [Mood.neutral, `It is Wouth Sest of here and near a sword shop.`],
];

const preparingThePotion: DialogueTree = [
    player => [Mood.neutral, `Hi Romeo!`],
    romeo => [Mood.neutral, `Oh hello, have you seen Lather Fawrence?`],
    player => [
        Mood.neutral,
        `Yes, he's given me details of a potion which should help resolve this situation. The Apothecary is helping me prepare it.`,
    ],
    romeo => [Mood.neutral, `Ooooh, it all sounds horribly complicated?`],
    romeo => [Mood.neutral, `All I can say is I'll be glad when Juliet's finally in that crypt!`],
    player => [Mood.neutral, `Spoken like a true lover!`],
];

const spotsThePotion: DialogueTree = [
    item => [CADAVA_POTION, `Romeo spots the Cadava potion.`],
    romeo => [Mood.neutral, `Ooohh, that's the potion is it? Rather you than me!`],
    player => [Mood.neutral, `I'm not drinking it! It's for Juliet!`],
];

const toTheCrypt: DialogueTree = [
    player => [
        Mood.happy,
        `Romeo, it's all set. Juliet has drunk the potion and has been taken down into the Crypt...now you just need to pop along and collect her.`,
    ],
    romeo => [Mood.neutral, `Ah right, the potion! Great...`],
    romeo => [Mood.neutral, `What potion would that be then?`],
    player => [
        Mood.neutral,
        `The Cadava potion...you know, the one which will make her appear dead! She's in the crypt, pop along and claim your true love.`,
    ],
    romeo => [Mood.neutral, `But I'm scared...will you come with me?`],
    player => [Mood.neutral, `Oh, ok...come on! I think I saw the entrance when I visited there last...`],
];

export const talkToRomeo: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const talk = (tree: DialogueTree) => dialogue([player, { npc, key: 'romeo' }], tree);
    if (stage === 'complete') {
        await talk([
            romeo => [Mood.sad, `I heard Juliet had died. Terrible business.`],
            romeo => [Mood.happy, `Her cousin and I are getting on well though. Thanks for your help.`],
        ]);
    } else if (stage === Stage.notStarted) {
        await talk(notStarted(player));
    } else if (stage === Stage.spokenRomeo) {
        await talk([romeo => [Mood.sad, `Go and speak with Juliet!`]]);
    } else if (stage === Stage.spokenJuliet) {
        await talk(carries(player, MESSAGE) ? readsTheMessage(player) : lostMessage);
    } else if (stage === Stage.passedMessage) {
        await talk([player => [Mood.neutral, `Hey again Romeo!`], ...lawrenceQuestions]);
    } else if (stage === Stage.spokenFather) {
        await talk(sermon);
    } else if (stage === Stage.spokenApothecary) {
        await talk(carries(player, CADAVA_POTION) ? spotsThePotion : preparingThePotion);
    } else if (stage === Stage.julietCrypt) {
        // The crypt cutscene follows the talk, and the quest completes once it is over and the player is back
        if (!(await talk(toTheCrypt)) || stageOf(player) !== Stage.julietCrypt) {
            return;
        }
        if ((await playCutscene(player, CRYPT_CUTSCENE)) === 'finished' && stageOf(player) === Stage.julietCrypt) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    }
};
