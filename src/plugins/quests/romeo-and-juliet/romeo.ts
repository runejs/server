import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute, goto } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CRYPT_CUTSCENE } from './cutscenes';
import { CADAVA_POTION, MESSAGE, QUEST_ID, Stage, carries, stageOf } from './stages';

/**
 * Romeo in Varrock square. His talk is the OSRS wiki's transcript of the 2006 rework, and 2009scape's RomeoDialogue
 * where the transcript only says "above"; moods are 2004scape's where it has the line. The transcript's "Start the
 * Romeo & Juliet quest?" box is later OSRS: its two answers are ordinary options, in the player's own words.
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
            player => [Mood.happy, `Yes..yes!\nPlease go on...don't let me interrupt...`],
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

/**
 * "...tell her that she is the love of my long", put right, and the quest taken on or not: every way in ends here. The two choices, and the
 * break in his line, as on aY_iTO5mqSo (26 February 2013), 0:36 to 0:40; "ok" on LoKzbkkwbfM (30 July 2007) too. Old School's transcript has
 * "Yes, okay." and "Maybe later?".
 */
const tellHerThat = (player: Player): DialogueTree => [
    romeo => [Mood.neutral, `Oh yeah...what you said...tell her that, it sounds much better!\nOh you're so good at this!`],
    options => [
        `Yes, ok, I'll let her know.`,
        [
            player => [Mood.neutral, `Yes, ok, I'll let her know.`],
            execute(() => {
                if (stageOf(player) === Stage.notStarted) {
                    player.setQuestProgress(QUEST_ID, Stage.spokenRomeo);
                }
            }),
            romeo => [Mood.happy, `Oh great! And tell her that I want to kiss her a give.`],
            player => [Mood.neutral, `You mean you want to give her a kiss!`],
            romeo => [Mood.neutral, `Oh you're good...you are good!`],
            romeo => [Mood.neutral, `I see I've picked a true professional...!`],
            ...whereIsJuliet,
        ],
        `Sorry Romeo, I've got better things to do right now but maybe later?`,
        [
            player => [Mood.quiz, `Sorry Romeo, I've got better things to do right now. Maybe later?`],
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

const seenHer = (player: Player): DialogueTree => [
    player => [Mood.happy, `Yes, I have seen her actually!`],
    player => [Mood.neutral, `At least, I think it was her... Blonde? A bit stressed?`],
    romeo => [Mood.happy, `Golly...yes, yes...you make her sound very interesting!`],
    romeo => [Mood.happy, `And I'll bet she's a bit of a fox!`],
    player => [Mood.neutral, `Well, I guess she could be considered attractive...`],
    romeo => [Mood.happy, `I'll bet she is!\nWooooooooo!`],
    romeo => [Mood.neutral, `Sorry, all that jubilation has made me forget what we were talking about.`],
    player => [Mood.neutral, `You were asking me about Juliet? You seemed to know her?`],
    romeo => [Mood.happy, `Oh yes, Juliet!`],
    romeo => [Mood.neutral, `The fox...could you tell her that she is the love of my long and that I life to be with her?`],
    player => [Mood.quiz, `What?\nSurely you mean that she is the love of your life and that you long to be with her?`],
    ...tellHerThat(player),
];

const notSeenHer = (player: Player): DialogueTree => [
    player => [Mood.neutral, `No sorry, I haven't seen her.`],
    romeo => [Mood.sad, `Oh...well, that's a shame...I was rather hoping you had.`],
    player => [Mood.quiz, `Why? Is she a fugitive? Does she owe you some money or something?`],
    romeo => [Mood.neutral, `Hmmm, she might do? Perhaps she does? How do you know?`],
    player => [Mood.neutral, `I don't know? I was asking 'YOU' how 'YOU' know Juliet!`],
    romeo => [
        Mood.neutral,
        `Ahh, yes Juliet, she's my one true love. Well, one of my one true loves! If you see her, could you tell her that she is the love of my long and that I life to be with her?`,
    ],
    player => [Mood.quiz, `What? Surely you mean that 'she is the love of your life and that you long to be with her?'`],
    ...tellHerThat(player),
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
    player => [Mood.quiz, `What? Surely you mean that 'she is the love of your life and that you long to be with her?'`],
    ...tellHerThat(player),
];

/** What Romeo says first, one of six picked at random. */
const LAMENTS = [
    `Blub! Blub...where is my Juliet? Have you seen her?`,
    `Looking for a blonde girl, goes by the name of Juliet..quite pretty...haven't seen her have you?`,
    `Juliet, Juliet, wherefore art thou Juliet? Have you seen my Juliet?`,
    `Oh woe is me that I cannot find my Juliet! You haven't seen Juliet have you?`,
    `Sadness surrounds me now that Juliet's father forbids us to meet. Have you seen my Juliet?`,
    `What is to become of me and my darling Juliet, I cannot find her anywhere, have you seen her?`,
];

const notStarted = (player: Player): DialogueTree => {
    const lament = LAMENTS[randomBetween(0, LAMENTS.length - 1)];
    return [
        romeo => [Mood.sad, lament],
        options => [
            `Yes, I have seen her actually!`,
            seenHer(player),
            `No sorry, I haven't seen her.`,
            notSeenHer(player),
            `Perhaps I could help to find her for you?`,
            describeJuliet(player),
        ],
    ];
};

/** Back before Juliet has been found. */
const nothingSoFar: DialogueTree = [
    player => [Mood.neutral, `Hello again, remember me?`],
    romeo => [Mood.neutral, `Of course, yes....how are.. you....ermmm...`],
    player => [Mood.neutral, `You haven't got a clue who I am do you?`],
    romeo => [
        Mood.neutral,
        `Not a clue my friend, but you seem to have a friendly face...a little blood stained, and perhaps in need of a wash, but friendly none the less.`,
    ],
    player => [Mood.neutral, `You asked me to look for Juliet for you!`],
    romeo => [Mood.happy, `Ah yes, Juliet...my sweet darling...what news?`],
    player => [Mood.neutral, `Nothing so far, but I need to ask a few questions?`],
    ...whereIsJuliet,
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
        `Oh yes, yes, of course!\n'Dearest Romeo, I am very pleased that you sent ${player.displayName} to look for me and to tell me that you still hold affliction...', Affliction! She thinks I'm diseased?`,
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
    player => [Mood.neutral, `Hello again Romeo!`],
    romeo => [
        Mood.quiz,
        `Ooh did you manage to survive one of Lather Fawrences sermons? I bet not, you were ages! I bet you snoozed on the welcome mat just as soon as you heard his voice!`,
    ],
    player => [Mood.neutral, `Did not!`],
    romeo => [Mood.neutral, `Oh, come on, come on, what did he say?`],
    (options, tag_SERMON_QUESTIONS) => [
        `He wants me to go to the Apothecary!`,
        [
            player => [Mood.neutral, `He wants me to go to the Apothecary!`],
            romeo => [Mood.neutral, `The Apothecary?`],
            romeo => [Mood.neutral, `Oh...is he the one who mixes up all them magical potion-ey things?`],
            player => [Mood.neutral, `Yeah, I think so...but the word potion-ey doesn't exist.`],
            romeo => [Mood.neutral, `Well, you just used it...so I guess it does exist!`],
            player => [Mood.neutral, `It doesn't matter...do you know where the Apothecary is?`],
            romeo => [Mood.neutral, `Why should I tell you?`],
            player => [Mood.neutral, `Because I'm doing you a favour!`],
            romeo => [
                Mood.neutral,
                `Right, yes...of course! Well, I think the potion-ey place is Wouth Sest of here and near a sword shop.`,
            ],
            goto('tag_SERMON_QUESTIONS'),
        ],
        `He seems keen for you to marry Juliet.`,
        [
            player => [Mood.neutral, `He seems very keen for you to marry Juliet.`],
            romeo => [Mood.happy, `Me too! I can't wait! Do you think it will be soon?`],
            player => [
                Mood.neutral,
                `I don't know, but I'll do what I can. It just seems a bit odd that Father Lawrence is so keen for you to marry?`,
            ],
            romeo => [
                Mood.neutral,
                `I can't imagine why he's so keen? Though, he was our messenger before you. Of course, he had a lot more hair back then...and I think we may have gone to school together...`,
            ],
            player => [Mood.quiz, `What, since you were kids?`],
            romeo => [Mood.happy, `Yeah! Thinking about it now, we called him 'Diddy Dorrence' back then!`],
            player => [
                Mood.neutral,
                `So, maybe, he just wants a bit of peace? And when you two are married, he won't have to traipse around delivering your messages anymore?`,
            ],
            romeo => [Mood.neutral, `Yes, the years haven't been good to him.`],
            goto('tag_SERMON_QUESTIONS'),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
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
    romeo => [
        Mood.neutral,
        `Well, I mean...it's probably delicious...and not dangerous at all. And you quite often see harmless drinks in a glowing sort of pink colour.`,
    ],
    player => [Mood.neutral, `Hmm, I'm not convinced...maybe you ought to try some before I give it to Juliet?`],
    romeo => [Mood.neutral, `Urgh! No way! Not in a million years!`],
    player => [Mood.neutral, `Ok...but you know what to do when I've given this to Juliet?`],
    romeo => [Mood.neutral, `Oh, yeah...sure Lather Fawrence explained all that to me...`],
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
    // The space before the comma is Jagex's: aY_iTO5mqSo (26 February 2013), 14:36
    player => [Mood.neutral, `Oh , ok...come on! I think I saw the entrance when I visited there last...`],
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
        await talk(nothingSoFar);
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
        // The scroll opens before the light is back (QSFUImmUpKs, 7 June 2007, 6:31)
        await playCutscene(player, CRYPT_CUTSCENE, { onPutBack: () => player.setQuestProgress(QUEST_ID, 'complete') });
    }
};

/** A second message shown to Romeo, who has read the first (the OSRS wiki's transcript). */
// UNVERIFIED (CQ-46): that he said it in 2006, his face, and that he does from when he has read it on; before that nothing
// comes of it. A film would settle them.
export const messageOnRomeo: itemOnNpcActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage !== 'complete' && stage < Stage.passedMessage) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await dialogue(
        [player, { npc, key: 'romeo' }],
        [romeo => [Mood.quiz, `Why are you waving that around at me as if it's something important?`]],
    );
};
