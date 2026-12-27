import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { fremennikName, isFremennik, isUnderWay, sibling, takesOn, trialOf } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Swensen the Navigator: viking_hallifred.rs2. */
export const SWENSEN = 'rs:swensen_the_navigator';

const takesPart = (player: Player): DialogueTree => [
    player => [
        Mood.happy,
        `I am trying to become a member of the Fremennik clan! The Chieftain told me that I may be able to gain your vote at the council of elders?`,
    ],
    swensen => [
        Mood.happy,
        `You wish to stop being an outerlander? I can understand that! I have no reason why I would prevent you becoming a Fremennik...`,
    ],
    swensen => [Mood.neutral, `...but you must first pass a little test for me to prove you are worthy.`],
    player => [Mood.quiz, `What kind of test?`],
    swensen => [
        Mood.neutral,
        `Well, I serve our clan as a navigator. The seas can be a fearful place when you know not where you are heading.`,
    ],
    swensen => [
        Mood.neutral,
        `Should something happen to me, all members of our tribe have some basic sense of direction so that they may always return safely home.`,
    ],
    swensen => [
        Mood.neutral,
        `If you are able to demonstrate to me that you too have a good sense of direction then I will recommend you to the rest of the council of elders immediately.`,
    ],
    player => [Mood.quiz, `Well, how would I go about showing that?`],
    swensen => [
        Mood.neutral,
        `Ah, a simple task! Below this building I have constructed a maze; should you be able to walk from one side to the other that will be proof to me.`,
    ],
    swensen => [Mood.quiz, `You wish to try my challenge?`],
    options => [
        `Yes`,
        [
            execute(() => takesOn(player, 'swensen')),
            player => [Mood.neutral, `A maze? Is that all? Sure, it sounds simple enough.`],
            swensen => [
                Mood.neutral,
                `I will warn you outerlander, this maze was designed by myself, and is of the most fiendish complexity!`,
            ],
            player => [Mood.bored, `Oh really? Watch and learn...`],
        ],
        `No`,
        [
            player => [
                Mood.neutral,
                `No thanks. I think I can get someone else to vouch for me to the council of elders, without going through a stupid maze like some lab rat.`,
            ],
            swensen => [
                Mood.sad,
                `Well, I am sorry you feel that way outerlander. I cannot vouch for you until you prove to me you have some skill that will benefit our clan somehow.`,
            ],
            swensen => [Mood.quiz, `What exactly is a 'lab rat' anyway?`],
            player => [Mood.angry, `Ah, forget it.`],
        ],
    ],
];

const ofSwensen = (player: Player): DialogueTree => {
    if (isFremennik(player)) {
        return [
            player => [Mood.happy, `Hello!`],
            swensen => [Mood.quiz, `Greetings to you ${sibling(player)} ${fremennikName(player)}! How fare you today?`],
            player => [Mood.happy, `I am fine thanks Swensen. How are you doing?`],
            swensen => [Mood.happy, `I am fine too!`],
        ];
    }
    if (!isUnderWay(player)) {
        return [
            player => [Mood.neutral, `Hello!`],
            swensen => [Mood.neutral, `Hello outerlander. This is my home, I would be grateful if you would leave.`],
            player => [Mood.sad, `Oh. Okay.`],
            swensen => [
                Mood.neutral,
                `I am sorry outerlander, I will not offer you hospitality until my Chieftain has vouched for your honesty. This is our way.`,
            ],
        ];
    }
    const state = trialOf(player, 'swensen');
    const ofTheMaze: DialogueTree =
        state === 'won'
            ? [
                  swensen => [
                      Mood.neutral,
                      `Greetings again outerlander! I must say, I am still impressed with the way you moved through my maze!`,
                  ],
                  player => [Mood.quiz, `Thanks. So I can rely on your vote in my favour at the council of elders?`],
                  swensen => [Mood.happy, `Absolutely! You will be an asset to the clan!`],
              ]
            : state
              ? [
                    player => [Mood.angry, `Man, your maze is pretty tough!`],
                    swensen => [
                        Mood.happy,
                        `Hahahaha it is the most complex route I have ever devised! I am truly a genius at navigation! The world will remember my name!`,
                    ],
                    player => [Mood.quiz, `Can't I do something else for your vote at the council of elders?`],
                    swensen => [Mood.neutral, `No, you cannot. It is my maze, or nothing.`],
                ]
              : [leadTo(takesPart)];
    return [player => [Mood.neutral, `Hello!`], ...orOfTheFlower(player, SWENSEN, ofTheMaze)];
};

export const talkToSwensen: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, ...bothAs(npc, 'swensen')], ofSwensen(player));
};
