import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Priest, SIGIL, Stage, carries, hasAnySilverlight, isDone, reach, stageOf, stateOf } from './stages';
import { handsSigil, talkToHelper } from './walks-off';

/** Father Badden, among the ruins of Uzer (572 t744 to 757 and t1240 to 1246, 3333 t1729 to 1740). */
const ofAgrithNaar: DialogueTree = [
    player => [Mood.quiz, `Tell me more about Agrith-Naar.`],
    badden => [
        Mood.neutral,
        `Agrith-Naar is not so much a demon as a force of nature. While he is in his own dimension his evil magics can reach everywhere in the world.`,
    ],
    badden => [
        Mood.neutral,
        `No one knows how far his power extends, but Reen and I believe that much of the suffering in the world is due to him.`,
    ],
    badden => [
        Mood.angry,
        `The accident that cripples a man, the storm that sweeps a ship under the sea, the sudden fire in the blood that makes a wolf pack attack a town - all that is Agrith-Naar!`,
    ],
];

const thePortalWasOpened: DialogueTree = [
    badden => [Mood.shock, `You opened a portal to a demon's realm? That must be why Denath is here!`],
    badden => [Mood.neutral, `It would be much easier to reach Agrith-Naar's realm from another demon's realm than from the mortal plane.`],
    badden => [Mood.scared, `Denath must have heard that the portal here was open and decided to make his move!`],
    leadTo(whatNow),
];

const thisCity: DialogueTree = [
    player => [Mood.quiz, `Why has he come to Uzer?`],
    badden => [Mood.confused, `I'm not sure. This city is very ancient, and its builders were powerful workers of evil magic.`],
    badden => [Mood.angry, `As that foul construct over there proves.`],
    badden => [Mood.quiz, `Perhaps there's something here he needs. Do you know what happened here?`],
    options => [
        `Tell me more about Agrith-Naar.`,
        [...ofAgrithNaar, leadTo(whatNow)],
        `Foul construct? Do you mean the golem?`,
        [
            player => [Mood.quiz, `Foul construct? Do you mean the golem?`],
            badden => [
                Mood.angry,
                `The golem, yes! An abomination in the eyes of holy Saradomin! A mockery of life! Right now Denath is more important, but once he is dealt with I should find some way to destroy it.`,
            ],
            player => [Mood.angry, `But the golem was created to fight a demon! You're on the same side!`],
            player => [Mood.neutral, `Thousands of years ago a demon attacked this city, but the golem army drove it off.`],
            player => [
                Mood.neutral,
                `When I last came here I opened the portal, and the demon was already dead - it had died of the wounds the golems inflicted.`,
            ],
            ...thePortalWasOpened,
        ],
        `Well I came here and opened a portal to a demon's realm.`,
        [player => [Mood.shifty, `Well I came here and opened a portal to a demon's realm...`], ...thePortalWasOpened],
        `So what do you want me to do?`,
        [leadTo(whatToDo)],
    ],
];

const ofDenath = (whatElse: DialogueTree): DialogueTree => [
    player => [Mood.quiz, `Tell me more about Denath.`],
    badden => [Mood.neutral, `We've been keeping an eye on Denath for some years now, but we've never been able to move against him.`],
    badden => [
        Mood.neutral,
        `He was part of the group that summoned Delrith, but he left Varrock before you arrived and defeated the demon.`,
    ],
    badden => [
        Mood.neutral,
        `He's been studying Agrith-Naar for years, but when he brought his group here we knew he was about to make his move.`,
    ],
    ...whatElse,
];

const howCanI = (player: Player): DialogueTree => [
    player => [Mood.quiz, `How can I do that?`],
    execute(() => reach(player, Stage.infiltrates)),
    badden => [Mood.neutral, `I don't know. You'll have to find some way to convince them you're one of them.`],
];
const neverTakePart: DialogueTree = [
    player => [Mood.angry, `I'd never take part in a demonic ritual!`],
    badden => [
        Mood.angry,
        `Oh, don't be so simple-minded! You'll be summoning a demon in order to kill it, to rid the world of great evil! You won't really be joining the group, just infiltrating it.`,
    ],
    leadTo(howCanI),
];

function whatToDo(): DialogueTree {
    return [
        player => [Mood.quiz, `So what do you want me to do?`],
        badden => [
            Mood.neutral,
            `You have to be in position to kill Agrith-Naar as soon as he is summoned. The best way to do that is to infiltrate the group that is summoning him!`,
        ],
        options => [`How can I do that?`, [leadTo(howCanI)], `I'd never take part in a demonic ritual!`, neverTakePart],
    ];
}

const afterDenath: DialogueTree = [
    options => [
        `Tell me more about Agrith-Naar.`,
        [...ofAgrithNaar, leadTo(whatNow)],
        `Why has he come to Uzer?`,
        [leadTo(() => thisCity)],
        `So what do you want me to do?`,
        [leadTo(whatToDo)],
    ],
];

function whatNow(): DialogueTree {
    return [
        options => [
            `Tell me more about Agrith-Naar.`,
            [...ofAgrithNaar, leadTo(whatNow)],
            `Tell me more about Denath.`,
            ofDenath(afterDenath),
            `So what do you want me to do?`,
            [leadTo(whatToDo)],
        ],
    ];
}

const reenSentMe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Reen sent me.`],
    ...(hasAnySilverlight(player)
        ? ([
              badden => [Mood.happy, `Saradomin be praised! And you have Silverlight! You're willing to help us, then?`],
              leadTo(whatNow),
          ] as DialogueTree)
        : ([
              badden => [Mood.happy, `Saradomin be praised!`],
              badden => [Mood.neutral, `But you will need Silverlight for this task. You should go back and get it.`],
          ] as DialogueTree)),
];

const whatBringsYou = (player: Player): DialogueTree => [
    badden => [Mood.quiz, `What brings you to this godsforsaken desert?`],
    options => [
        `Reen sent me.`,
        [leadTo(reenSentMe)],
        `Just passing through.`,
        [
            player => [Mood.neutral, `Just passing through.`],
            badden => [Mood.sad, `Oh dear. I was hoping ${player.displayName} would arrive.`],
        ],
    ],
];

/** What the player has to tell him, by how far they are. */
const news = (player: Player): [string, DialogueTree] => {
    const stage = stageOf(player);
    if (stage < Stage.inGroup) {
        return [
            `I haven't managed to infiltrate the group yet.`,
            [
                player => [Mood.sad, `I haven't managed to infiltrate the group yet.`],
                badden => [Mood.sad, `Oh dear. Do try again. You must be in place when they summon the demon!`],
            ],
        ];
    }
    if (stage < Stage.knowsOfBook) {
        return [
            `I managed to get into the group.`,
            [
                player => [Mood.happy, `I managed to get into the group.`],
                badden => [Mood.happy, `Oh, that is good! Make sure you are in place when they summon the demon!`],
            ],
        ];
    }
    if (stage < Stage.bookRead) {
        return [
            `Did you see anything happen here last night?`,
            [
                player => [Mood.quiz, `Did you see anything happen last night?`],
                badden => [Mood.angry, `I was sleeping last night. I'm only human after all!`],
                badden => [Mood.confused, `But I had this odd dream, about fear and panic, and... fire...`],
            ],
        ];
    }
    return [
        `I don't think Denath is being honest with his wizards.`,
        [
            player => [Mood.shifty, `I don't think Denath is being honest with his wizards.`],
            badden => [Mood.angry, `Of course he isn't! You expect an evil sorcerer to be honest with anyone?`],
        ],
    ];
};

const howIsItGoing = (player: Player): DialogueTree => [
    badden => [Mood.quiz, `How is it going?`],
    options => [
        ...news(player),
        `Tell me more about Agrith-Naar.`,
        ofAgrithNaar,
        `Tell me more about Denath.`,
        ofDenath([]),
        ...(stageOf(player) < Stage.inGroup ? [`I'd never take part in a demonic ritual!`, neverTakePart] : []),
    ],
];

const inTheStorm = (player: Player): DialogueTree => [
    badden => [Mood.quiz, `What's happening? The wind suddenly picked up! It's a desert sandstorm!`],
    player => [Mood.shock, `Denath was Agrith-Naar all along! We've just sent him back to his own dimension!`],
    badden => [Mood.scared, `Saradomin protect us! From his own dimension he'll be able to wreak havoc!`],
    player => [Mood.shock, `You've got to help me summon him again, so I can slay him with Silverlight!`],
    badden => [Mood.neutral, `All right!`],
    ...(carries(player, SIGIL)
        ? ([player => [Mood.neutral, `You'll need to hold this sigil for the ritual.`], handsSigil(player)] as DialogueTree)
        : ([
              player => [Mood.neutral, `But first I'll need to get you a demonic sigil.`],
              badden => [Mood.neutral, `All right, I'll wait here.`],
          ] as DialogueTree)),
];

const treeFor = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage <= Stage.started) {
        return whatBringsYou(player);
    }
    return stage >= Stage.denathGone && stateOf(player).badden === Priest.inUzer ? inTheStorm(player) : howIsItGoing(player);
};

export const talkToBadden: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!isDone(player)) {
        await talkToHelper(player, npc, 'badden', treeFor(player));
    }
};
