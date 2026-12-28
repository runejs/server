import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';

/**
 * The mourner who keeps an eye on Edmond's house (718), who has something else to say as the digging goes on. Before the quest, while the
 * soil is softened, once it is dug and once the pipe is open he is RuneScape's transcript's; the two between are Lost City 377's, from
 * before the rework.
 *
 * UNVERIFIED (CB-120): those two, for whoever has yet to find berries, and for whoever has just been given the mask. A film would settle them.
 */
const BEFORE: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    mourner => [Mood.quiz, `Do you have a problem traveller?`],
    player => [Mood.happy, `No, I just wondered why you're wearing that outfit... Is it fancy dress?`],
    mourner => [Mood.shock, `No! It's for protection.`],
    player => [Mood.quiz, `Protection from what?`],
    mourner => [Mood.neutral, `The plague of course...`],
];

const NOTHING = `Nothing, just being polite.`;
const BEGUN: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    mourner => [Mood.angry, `What do you want?`],
    options => [
        `Who are you?`,
        [
            player => [Mood.quiz, `Who are you?`],
            mourner => [
                Mood.neutral,
                `I'm a mourner. It's my job to help heal the plague victims of West Ardougne and to make sure the disease is contained.`,
            ],
            player => [Mood.neutral, `Very noble of you.`],
            mourner => [Mood.neutral, `If you come down with any symptoms such as flu or nightmares let me know immediately.`],
        ],
        NOTHING,
        [player => [Mood.neutral, NOTHING], mourner => [Mood.confused, `Hmmm, ok then. Be on your way.`]],
    ],
];

const SYMPTOMS = `What are the symptoms?`;
const FEEL_FINE = `No, I feel fine.`;
const WHERE_FROM = `No, but can you tell me where the plague came from?`;
const HAS_MASK: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    mourner => [Mood.quiz, `Are you ok?`],
    player => [Mood.happy, `Yes, I'm fine thanks.`],
    mourner => [Mood.quiz, `Have you experienced any plague symptoms?`],
    options => [
        SYMPTOMS,
        [
            player => [Mood.quiz, SYMPTOMS],
            mourner => [Mood.neutral, `First you'll come down with heavy flu,\nthis is usually followed by horrifying nightmares.`],
            player => [Mood.confused, `I used to have nightmares when I was younger.`],
            mourner => [Mood.neutral, `Not like these I assure you. Soon after a thick black liquid will seep from your nose and eyes.`],
            player => [Mood.shock, `Yuck!`],
            mourner => [Mood.neutral, `When it gets to that stage there's nothing we can do for you.`],
        ],
        FEEL_FINE,
        [
            player => [Mood.confused, FEEL_FINE],
            mourner => [Mood.neutral, `Well if you take a turn for the worse let me know straight away.`],
            player => [Mood.quiz, `Can you cure it then?`],
            mourner => [Mood.neutral, `No... But you will have to be treated.`],
            player => [Mood.shock, `Treated?`],
            mourner => [
                Mood.neutral,
                `We have to take measures to contain the disease. That's why you must let us know immediately if you take a turn for the worse.`,
            ],
        ],
        WHERE_FROM,
        [
            player => [Mood.quiz, WHERE_FROM],
            mourner => [
                Mood.neutral,
                `It all started when King Tyras of West Ardougne came back from one of his visits to the lands west of here.`,
            ],
            mourner => [Mood.neutral, `Some of his men must have unknowingly caught it out there and brought it back with them`],
        ],
    ],
];

const DIGGING: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    mourner => [Mood.quiz, `What are you up to with old man Edmond?`],
    player => [Mood.confused, `Nothing, we've just been chatting.`],
    mourner => [Mood.quiz, `What about his daughter?`],
    player => [Mood.confused, `Oh, you know about that then?`],
    mourner => [Mood.quiz, `We know everything that goes on in Ardougne. We have to if we are to contain the plague.`],
    player => [Mood.confused, `Have you seen his daughter recently?`],
    mourner => [
        Mood.neutral,
        `I imagine she's caught the plague. Either way she won't be allowed out of West Ardougne, the risk is too great.`,
    ],
];
const HAS_DUG: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    mourner => [Mood.quiz, `Been digging have we?`],
    player => [Mood.confused, `What do you mean?`],
    mourner => [Mood.neutral, `Your hands are covered in mud.`],
    player => [Mood.shifty, `Oh that...`],
    mourner => [Mood.quiz, `Funny, you don't look like the gardening type.`],
    player => [Mood.happy, `Oh no, I love gardening! It's my favorite pastime.`],
];
const AFTERWARDS: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    mourner => [Mood.quiz, `What are you up to?`],
    player => [Mood.neutral, `Nothing.`],
    mourner => [Mood.quiz, `I don't trust you.`],
    player => [Mood.neutral, `You don't have to.`],
    mourner => [Mood.angry, `If I find you attempting to cross the wall I'll make sure you never return.`],
];

const says = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) return BEFORE;
    if (stage === Stage.started) return BEGUN;
    if (stage === Stage.hasMask) return HAS_MASK;
    if (stage <= Stage.soilIsSoft) return DIGGING;
    return stage < Stage.openedPipe ? HAS_DUG : AFTERWARDS;
};
export const MOURNER_BY_EDMONDS: DialogueTree = [leadTo(says)];

/** Whoever is still looking for her may ask about her. */
export const isLookingForElena = (player: Player): boolean => stageOf(player) < Stage.freedElena;
/** Whoever has been turned away at the black cross may ask for clearance, until she is out. */
export const wantsClearance = (player: Player): boolean => stageOf(player) >= Stage.wasTurnedAway && isLookingForElena(player);

const KIDNAPPED = `There's a kidnap victim inside!`;
const HAVE_MASK = `I've got a gasmask though...`;
const CRAZY = `Yes, I'm utterly crazy.`;
export const NEEDS_CLEARANCE = `I need clearance to enter a plague house.`;
export const ASKS_HEAD_MOURNER: DialogueTree = [
    player => [Mood.neutral, `I need clearance to enter a plague house. It's in the southeast corner of West Ardougne.`],
    mourner => [Mood.shock, `You must be nuts, absolutely not!`],
    options => [
        KIDNAPPED,
        [
            player => [Mood.angry, KIDNAPPED],
            mourner => [Mood.neutral, `Well they're as good as dead then, no point in trying to save them.`],
        ],
        HAVE_MASK,
        [
            player => [Mood.confused, HAVE_MASK],
            mourner => [Mood.neutral, `It's not regulation. Anyway you're not properly trained to deal with the plague.`],
            player => [Mood.confused, `How do I get trained?`],
            mourner => [Mood.neutral, `It requires a strict 18 months of training.`],
            player => [Mood.angry, `I don't have that sort of time.`],
        ],
        CRAZY,
        [player => [Mood.confused, CRAZY], mourner => [Mood.angry, `You're wasting my time, I have a lot of work to do!`]],
    ],
];
