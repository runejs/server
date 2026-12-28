import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, isComplete, setStage, stageOf } from './stages';

/**
 * The four adventurers camped in Lumbridge Swamp: Lost City 377's warrior_zanaris.rs2, archer_zanaris.rs2, monk_zanaris.rs2 and
 * wizard_zanaris.rs2. The Warrior's way to the leprechaun is on both films, word for word.
 *
 * What the other three say, the Warrior's other answers, and what all four say later on is Lost City's, and recorded or in a later game's transcript too;
 * the faces there are Lost City's.
 */
type Label = 'start' | 'campedOut' | 'who' | 'what' | 'here' | 'hidden' | 'noSuchThing' | 'adventures' | 'pleaseTell' | 'dontKnow';

const askAbout = (goTo: GoTo<Label>) => (): unknown[] => [
    `Who's Zanaris?`,
    [goTo('who')],
    `What's Zanaris?`,
    [goTo('what')],
    `What makes you think it's out here?`,
    [goTo('here')],
];
/** The films print the second choice with a full stop after the first question and an exclamation mark after the third. */
const hiddenOrNot = (goTo: GoTo<Label>, noSuchThing: string) => (): unknown[] => [
    `If it's hidden how are you planning to find it?`,
    [goTo('hidden')],
    noSuchThing,
    [goTo('noSuchThing')],
];

const warriorParts = (player: Player): Parts<Label> => ({
    start: goTo => [
        warrior => [Mood.neutral, `Hello there traveller.`],
        options => [
            `What are you camped out here for?`,
            [goTo('campedOut')],
            `Do you know any good adventures I can go on?`,
            [goTo('adventures')],
        ],
    ],
    campedOut: goTo => [
        player => [Mood.quiz, `What are you camped here for?`],
        warrior => [Mood.neutral, `We're looking for Zanaris...GAH! I mean we're not here for any particular reason at all.`],
        options => askAbout(goTo)(),
    ],
    who: goTo => [
        player => [Mood.quiz, `Who's Zanaris?`],
        warrior => [
            Mood.neutral,
            `Ahahahaha! Zanaris isn't a person! It's a magical hidden city filled with treasures and rich.. uh, nothing. It's nothing.`,
        ],
        options => hiddenOrNot(goTo, `There's no such thing.`)(),
    ],
    what: goTo => [
        player => [Mood.quiz, `What's Zanaris?`],
        warrior => [Mood.neutral, `I don't think we want other people competing with us to find it. Forget I said anything.`],
        options => [`Please tell me.`, [goTo('pleaseTell')], `Oh well. Never mind.`, [player => [Mood.neutral, `Oh well. Never mind.`]]],
    ],
    here: goTo => [
        player => [Mood.quiz, `What makes you think it's out here?`],
        warrior => [
            Mood.neutral,
            `Don't you know of the legends that tell of the magical city, hidden in the swam... Uh, no, you're right, we're wasting our time here.`,
        ],
        options => hiddenOrNot(goTo, `There's no such thing!`)(),
    ],
    hidden: goTo => [
        player => [Mood.quiz, `If it's hidden how are you planning to find it?`],
        warrior => [
            Mood.neutral,
            `Well, we don't want to tell anyone else about that, because we don't want anyone else sharing in all that glory and treasure.`,
        ],
        options => [`Please tell me.`, [goTo('pleaseTell')], `Looks like you don't know either.`, [goTo('dontKnow')]],
    ],
    dontKnow: () => [
        player => [Mood.confused, `Well, it looks to me like YOU don't know EITHER seeing as you're all just sat around here.`],
        warrior => [Mood.angry, `Of course we know! We just haven't found which tree the stupid leprechaun's hiding in yet!`],
        warrior => [Mood.angry, `GAH! I didn't mean to tell you that! Look, just forget I said anything okay?`],
        player => [Mood.quiz, `So a leprechaun knows where Zanaris is eh?`],
        execute(() => setStage(player, Stage.started)),
        warrior => [
            Mood.confused,
            `Ye.. uh, no. No, not at all. And even if he did - which he doesn't - he DEFINITELY ISN'T hiding in some tree around here. Nope, definitely not. Honestly.`,
        ],
        player => [Mood.happy, `Thanks for the help!`],
        warrior => [Mood.confused, `Help? What help? I didn't help! Please don't say I did, I'll get in trouble!`],
    ],
    noSuchThing: goTo => [
        player => [Mood.angry, `There's no such thing!`],
        warrior => [Mood.neutral, `When we've found Zanaris you'll... GAH! I mean, we're not here for any particular reason at all.`],
        options => askAbout(goTo)(),
    ],
    adventures: goTo => [
        player => [Mood.quiz, `Do you know any good adventures I can go on?`],
        warrior => [
            Mood.neutral,
            `Well we're on an adventure right now. Mind you, this is OUR adventure and we don't want to share it - find your own!`,
        ],
        options => [
            `Please tell me.`,
            [goTo('pleaseTell')],
            `I don't think you've found a good adventure at all!`,
            [
                player => [Mood.angry, `I don't think you've found a good adventure at all!`],
                warrior => [Mood.angry, `Hah! Adventurers of our calibre don't just hang around in forests for fun, whelp!`],
                player => [Mood.quiz, `Oh really?`],
                goTo('campedOut'),
            ],
        ],
    ],
    pleaseTell: () => [
        player => [Mood.quiz, `Please tell me?`],
        warrior => [Mood.neutral, `No.`],
        player => [Mood.quiz, `Please?`],
        warrior => [Mood.neutral, `No!`],
        player => [Mood.quiz, `PLEEEEEEEEEEEEEEEEEEEEEEASE???`],
        warrior => [Mood.angry, `NO!`],
    ],
});

const warriorLater = (player: Player): DialogueTree => {
    if (isComplete(player)) {
        return [
            player => [
                Mood.happy,
                `Hey, thanks for all the information. It REALLY helped me out in finding the lost city of Zanaris and all.`,
            ],
            warrior => [
                Mood.sad,
                `Oh please don't say that anymore! If the rest of my party knew I'd helped you they'd probably throw me out and make me walk home by myself!`,
            ],
            warrior => [Mood.quiz, `So anyway, what have you found out? Where is the fabled Zanaris? Is it all the legends say it is?`],
            player => [Mood.happy, `You know.... I think I'll keep that to myself.`],
        ];
    }
    if (stageOf(player) === Stage.started) {
        return [
            player => [
                Mood.quiz,
                `So let me get this straight: I need to search the trees around here for a leprechaun; and then when I find him, he will tell me where this 'Zanaris' is?`,
            ],
            warrior => [
                Mood.confused,
                `What? How did you know that?\nUh... I mean, no, no you're very wrong.\nVery wrong, and not right at all, and I\ndefinitely didn't tell you about that at all.`,
            ],
        ];
    }
    return [
        player => [Mood.quiz, `Have you found anything yet?`],
        warrior => [Mood.happy, `We're still searching for Zanaris...GAH! I mean we're not doing anything here at all.`],
        player => [Mood.sad, `I haven't found it yet either.`],
    ];
};

export const talkToWarrior: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Parameters<typeof dialogue>[0] = [player, { npc, key: 'warrior' }];
    if (stageOf(player) === Stage.notStarted) {
        await converse(participants, warriorParts(player), 'start');
    } else {
        await dialogue(participants, warriorLater(player));
    }
};

/** What one of the other three says before the quest, as the player looks for the leprechaun, and from then on. */
const byStage =
    (before: DialogueTree, looking: DialogueTree, later: DialogueTree): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        const stage = stageOf(player);
        await dialogue(
            [player, { npc, key: 'adventurer' }],
            stage === Stage.notStarted ? before : stage === Stage.started ? looking : later,
        );
    };

const foundItAlready: DialogueTree = [
    player => [Mood.quiz, `So you didn't find the entrance to Zanaris yet, huh?`],
    adventurer => [Mood.angry, `Don't tell me a novice like YOU has found it!`],
    player => [Mood.neutral, `Yep. Found it REALLY easily too.`],
    adventurer => [
        Mood.confused,
        `...I cannot believe that someone like YOU could find the portal where experienced adventurers such as ourselves could not.`,
    ],
    player => [Mood.happy, `Believe what you want. Enjoy your little camp fire.`],
];

export const talkToArcher = byStage(
    [
        player => [Mood.quiz, `Why are you guys hanging around here?`],
        adventurer => [Mood.angry, `(ahem)...'Guys'?`],
        player => [Mood.neutral, `Uh... yeah, sorry about that.\nWhy are you all standing around out here?`],
        adventurer => [Mood.neutral, `Well, that's really none of your business.`],
    ],
    [
        player => [Mood.quiz, `So I hear theres a leprechaun around here who can show me the way to Zanaris?`],
        adventurer => [Mood.shock, `...W-what? How did you..?`],
        adventurer => [Mood.angry, `No. You're wrong. Now go away.`],
    ],
    foundItAlready,
);

export const talkToMonk = byStage(
    [player => [Mood.quiz, `Why are all of you standing around here?`], adventurer => [Mood.angry, `None of your business. Get lost.`]],
    [
        player => [Mood.quiz, `Have you found the tree with the leprechaun yet?`],
        adventurer => [Mood.confused, `No, we've looked for ages but haven't... Hey!\nWait a minute! How did you know about that?`],
        player => [Mood.happy, `Thanks for the information!`],
        adventurer => [Mood.angry, `...You tricked me. I'm not talking to you anymore.`],
    ],
    [adventurer => [Mood.neutral, `I already told you. I'm not talking to you anymore.`]],
);

export const talkToWizard = byStage(
    [
        player => [Mood.quiz, `Why are all of you standing around here?`],
        adventurer => [
            Mood.happy,
            `Hahaha you dare talk to a mighty wizard such as myself? I bet you can't even cast windstrike yet amateur!`,
        ],
        player => [Mood.neutral, `...You're an idiot.`],
    ],
    [
        player => [Mood.quiz, `Found that leprechaun yet?`],
        adventurer => [Mood.happy, `Hahaha go away amateur!\nYou're not worthy of joining our great group!`],
        player => [Mood.neutral, `...right.`],
    ],
    [
        adventurer => [Mood.happy, `Hahaha you're such an amateur!`],
        adventurer => [Mood.happy, `Go away and play with some cabbage amateur!`],
        player => [Mood.neutral, `...right.`],
    ],
);
