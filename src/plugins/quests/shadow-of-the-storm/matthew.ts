import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { callsThemTogether, takesPlacesAgain } from './ritual';
import type { Room } from './room';
import { BLACK_SILVERLIGHT, BOOK, SIGIL, Stage, carries, hasAnySilverlight, isDone, missing, reach, setStage, stageOf } from './stages';

/** Matthew, who wants to know what they are part of: 572 t908 to 916, t1075 to 1104 and t1323 to 1328, 3333 the same. */
const ofMould: DialogueTree = [
    player => [Mood.quiz, `Do you have the demonic sigil mould?`],
    matthew => [Mood.neutral, `No, I think Jennifer has it.`],
];

const ofJosef = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Do you know what happened to Josef?`],
    matthew => [Mood.shifty, `Shh! Listen, Denath doesn't know this...`],
    matthew => [
        Mood.neutral,
        `When we joined him, Denath told us we were going to learn all the secrets of demonic magic, but we still don't know anything.`,
    ],
    matthew => [
        Mood.sad,
        `The others, they just think they're terribly evil, with their sigils and the incantation they learned by rote. But Josef and I wanted more - we wanted to know how it worked.`,
    ],
    matthew => [
        Mood.shifty,
        `Josef was more curious than me. Last night, he secretly read a book that Denath was keeping from us. He didn't know I was awake, but I saw what happened.`,
    ],
    matthew => [Mood.scared, `I saw him read it, and then his face turned white, and he took the book and ran through the portal.`],
    matthew => [
        Mood.sad,
        `But Denath was waking up, and when he saw Josef was gone he went through the portal to look for him. A bit later Denath returned, without Josef or the book.`,
    ],
    matthew => [
        Mood.neutral,
        `Josef didn't have money for the magic carpet, and he can't have got far in the desert at night with that heavy book.`,
    ],
    execute(() => stageOf(player) >= Stage.knowsWords && reach(player, Stage.knowsOfBook)),
    matthew => [
        Mood.neutral,
        `Josef must have hidden the book somewhere in the ruins, before Denath followed him. If you could find it, we'd know what it was that frightened him. We'd know what Denath is really up to!`,
    ],
];

const areYouHisReplacement = (player: Player): DialogueTree => [
    matthew => [Mood.happy, `Hello. Are you Josef's replacement?`],
    leadTo(whatOfHim),
];
function whatOfHim(): DialogueTree {
    return [
        options => [
            `Yes, I suppose I am.`,
            [
                player => [Mood.neutral, `Yes, I suppose I am.`],
                matthew => [Mood.sad, `It just goes to show how little Denath values us.`],
                player => [Mood.quiz, `What do you mean?`],
                matthew => [
                    Mood.sad,
                    `Denath told us we would learn the secrets of demonic magic, but all we've done is memorize one incantation. And now he replaces poor Josef with the next person who comes along!`,
                ],
                leadTo(whatOfHim),
            ],
            `Do you have the demonic sigil mould?`,
            ofMould,
            `Do you know what happened to Josef?`,
            [leadTo(ofJosef)],
        ],
    ];
}

const noBook: DialogueTree = [
    matthew => [Mood.quiz, `Did you find that book?`],
    options => [
        `Not yet.`,
        [
            player => [Mood.sad, `Not yet.`],
            matthew => [
                Mood.sad,
                `I really want to know what's in it. I think Denath is hiding something from us, but we won't know what unless we read that book!`,
            ],
        ],
        `Do you have the demonic sigil mould?`,
        ofMould,
    ],
];

const hasTheSword = (room: Room): DialogueTree => [
    player => [Mood.happy, `This is the demon-slaying sword Silverlight, the only weapon that can kill Agrith-Naar!`],
    matthew => [Mood.happy, `Thank goodness! I think Denath is nearly ready for the ritual. We must prepare!`],
    execute(() => void callsThemTogether(room)),
];
const hasNoSword: DialogueTree = [
    // "I need find": the transcript's
    player => [Mood.sad, `But I need find a way to smuggle Silverlight in here. It's the only weapon that can defeat Agrith-Naar!`],
    matthew => [Mood.happy, `Thank goodness! I will try to stall the ritual until you have Silverlight. Hurry!`],
];

const readsTheBook = (room: Room, name = room.player.displayName): DialogueTree => [
    matthew => [Mood.quiz, `Did you find that book?`],
    player => [Mood.neutral, `Yes. The golem saw Josef hide it in one of the broken kilns in the city.`],
    matthew => [Mood.quiz, `Did the golem see what happened to Josef?`],
    player => [Mood.sad, `It said Denath killed him.`],
    matthew => [Mood.shock, `Oh no!`],
    matthew => [Mood.sad, `I knew Denath was a dark wizard but I didn't think he'd kill one of his disciples.`],
    matthew => [Mood.shifty, `Let me look at the book then.`],
    text => `Matthew quickly reads the book then hands it back to you.`,
    matthew => [
        Mood.confused,
        `I don't understand. What's in here that Denath thought was worth killing over? Josef must have worked something out - but what?`,
    ],
    matthew => [
        Mood.neutral,
        `But look at the incantation in the book. The words are in the reverse order to the order that Denath taught us.`,
    ],
    player => [Mood.quiz, `The incantation in the book is backwards?`],
    matthew => [
        Mood.neutral,
        `More likely the book has the correct incantation and the one Denath taught us was backwards. But what does that mean?`,
    ],
    matthew => [
        Mood.scared,
        `${name}, I'm not happy about this ritual. I don't think Agrith-Naar is going to grant all our wishes, I think he's going to kill us all. But if I try to stop it, Denath will kill me like he did Josef!`,
    ],
    // 572 t1086 and 1087; the later build has made one box of it and the next
    player => [Mood.shifty, `Don't worry. I'm here to kill the demon!`],
    execute(() => reach(room.player, Stage.bookRead)),
    leadTo(player => (carries(player, BLACK_SILVERLIGHT) ? hasTheSword(room) : hasNoSword)),
];

/** While they wait for Denath; one who had no sword then may have brought it since. */
const areYouPrepared = (room: Room): DialogueTree => [
    matthew => [Mood.quiz, `Are you prepared for the ritual? You must be ready to slay Agrith-Naar when he appears.`],
    player => [Mood.scared, `I'll get ready.`],
    execute(() => carries(room.player, BLACK_SILVERLIGHT) && void callsThemTogether(room)),
];

const whatHappened: DialogueTree = [
    player => [Mood.confused, `I don't understand what happened!`],
    matthew => [Mood.scared, `Denath must have been Agrith-Naar all along!`],
    matthew => [Mood.neutral, `Ellemar's book said that Agrith-Naar can only use his powerful magics from the demon plane.`],
    matthew => [
        Mood.neutral,
        `Ellemar must have trapped him in human form to stop him using his magics. That must be what the last pages of the book said.`,
    ],
    matthew => [
        Mood.scared,
        `So the reason he assembled us was to send him back to his own plane, where he would be much more powerful! That's why the ritual was backwards!`,
    ],
    matthew => [Mood.scared, `He's already started to close the portal to trap us. Who knows what else he could do?`],
    matthew => [
        Mood.happy,
        `But if we can perform the ritual forwards then you can kill him using Silverlight and end his evil magics once and for all!`,
    ],
];

const HOW_MANY = [
    '',
    `We're ready to perform the ritual. We just need one more person!`,
    `We'll be ready to perform the ritual soon, but you need to find two more people.`,
    `We need to get everyone back in here! We need three more people to perform the ritual!`,
    `We need to get everyone back in here! We need four more people to perform the ritual!`,
];

const needsMore = (player: Player): DialogueTree => [
    matthew => [
        Mood.scared,
        stageOf(player) === Stage.denathGone
            ? `We've got to perform the ritual again, forwards this time, so you can kill Agrith-Naar. I'll prepare for it here while you find four more people.`
            : HOW_MANY[missing(player)],
    ],
    options => [
        `Okay.`,
        [player => [Mood.neutral, `Okay!`], matthew => [Mood.scared, `Hurry!`]],
        `I don't understand what happened!`,
        whatHappened,
    ],
];

const isReady = (room: Room): DialogueTree => [
    player => [Mood.neutral, `Yes.`],
    leadTo(player => {
        if (!carries(player, SIGIL)) {
            return [matthew => [Mood.quiz, `Where's your demonic sigil? You'll need that in order to lead the ritual.`]];
        }
        if (!hasAnySilverlight(player)) {
            return [matthew => [Mood.quiz, `Where is Silverlight? It's impossible to kill Agrith-Naar without that magic sword!`]];
        }
        return [
            matthew => [Mood.scared, `*gulp*  Okay, here we go...`],
            execute(() => {
                setStage(player, Stage.eightAgain);
                takesPlacesAgain(room);
            }),
        ];
    }),
];

const eightOfUs = (room: Room): DialogueTree => [
    matthew => [Mood.neutral, `We've got eight people now. Are you ready to summon Agrith-Naar and slay him?`],
    options => [
        `Yes.`,
        [leadTo(() => isReady(room))],
        `No.`,
        [player => [Mood.neutral, `No.`], matthew => [Mood.scared, `Do hurry! We haven't got much time!`]],
        `I don't understand what happened!`,
        whatHappened,
    ],
];

const treeFor = (room: Room): DialogueTree => {
    const { player } = room;
    const stage = stageOf(player);
    if (stage < Stage.knowsOfBook) {
        return areYouHisReplacement(player);
    }
    if (stage < Stage.bookRead) {
        return player.inventory.has(BOOK) ? readsTheBook(room) : noBook;
    }
    if (stage < Stage.firstRitual) {
        return areYouPrepared(room);
    }
    if (stage === Stage.firstRitual) {
        return [matthew => [Mood.scared, `This is it! Get to your place in the circle and say the words!`]];
    }
    if (stage === Stage.eightAgain) {
        return [
            matthew => [Mood.scared, `What are we waiting for? You must lead the ritual and kill Agrith-Naar! We're all counting on you!`],
        ];
    }
    return missing(player) ? needsMore(player) : eightOfUs(room);
};

export const talkToMatthew = async (room: Room, npc: Npc): Promise<void> => {
    if (!isDone(room.player)) {
        await dialogue([room.player, { npc, key: 'matthew' }], treeFor(room));
    }
};
