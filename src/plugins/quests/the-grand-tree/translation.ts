import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, goesFrom } from './stages';

/**
 * What Hazelmere said, put together out of five choices: king_narnode.rs2. One wrong answer leads on to choices without the right ones, and only
 * the last box tells.
 */
const NONE = 'None of the above.';
interface Round {
    right: string;
    /** For whoever has had them all right so far, and for whoever has not. */
    whileRight: string[];
    onceWrong: string[];
}
const alike = (...choices: string[]): Round => ({ right: NONE, whileRight: choices, onceWrong: choices });

const ROUNDS: Round[] = [
    alike(
        'King Narnode must be stopped, he is a madman!',
        'Praise be to the great Zamorak!',
        'Do you have any bread? I do like bread.',
        'The time has come to attack!',
        NONE,
    ),
    alike(
        'The tree is fine, you have nothing to fear.',
        'You must come and see me!',
        'The tree needs watering as there has been drought.',
        'Grave danger lies ahead, only the bravest will linger.',
        NONE,
    ),
    {
        right: "A man came to me with the King's seal.",
        whileRight: [
            'Time is of the essence! We must move quickly.',
            "A man came to me with the King's seal.",
            'There is no need for haste, just send a runner.',
            'You must act now or we will all die!',
            NONE,
        ],
        onceWrong: [
            'Time is of the essence! We must move quickly.',
            'There is no need for haste, just send a runner.',
            'You must act now or we will all die!',
            'Time passes us by.',
            NONE,
        ],
    },
    {
        right: 'I gave the man Daconia rocks.',
        whileRight: [
            'I gave the man Daconia rocks.',
            'You must use force!',
            'Use a bucket of milk from a scared cow.',
            'Take this banana to him, he will understand.',
            NONE,
        ],
        onceWrong: [
            'You must use force!',
            'Use a bucket of milk from a scared cow.',
            'Take this banana to him, he will understand.',
            'Only Adamantite is any use.',
            NONE,
        ],
    },
    {
        right: 'And Daconia rocks will kill the tree!',
        whileRight: [
            'All with be fine on the third night.',
            'You must wait till the second night.',
            'Nothing will help us now!',
            'And Daconia rocks will kill the tree!',
        ],
        onceWrong: [
            'All with be fine on the third night.',
            'You must wait till the second night.',
            'Nothing will help us now!',
            'The tree will die in five days!',
        ],
    },
];
/** One is cut short as it is said. */
const SAID: Record<string, string> = { 'There is no need for haste, just send a runner.': 'There is no need for haste.' };

const isRightlyTold = (player: Player): DialogueTree => [
    king => [
        Mood.sad,
        `Of course! I should've known!\nSomeone must've forged my royal seal.\nHazelmere thought I sent him for the Daconia stones!`,
    ],
    player => [Mood.quiz, `What are Daconia stones?`],
    king => [
        Mood.neutral,
        `Hazelmere created the Daconia stones. They are a safety measure, in case the tree grew out of control. They're the only thing that can kill the tree.`,
    ],
    king => [Mood.shock, `This is terrible! The stones must be recovered!`],
    player => [Mood.quiz, `Can I help?`],
    execute(() => goesFrom(player, Stage.heardHazelmere, Stage.toldKing)),
    king => [
        Mood.neutral,
        `First I must warn the tree guardians. Please, could you tell the chief tree guardian Glough. He lives in a tree house just in front of the Grand Tree.`,
    ],
    king => [Mood.neutral, `If he's not there he will be at his girlfriend Anita's place. Meet me back here once you've told him.`],
    player => [Mood.neutral, `OK! I'll be back soon.`],
];
const isWronglyTold: DialogueTree = [
    king => [Mood.shock, `Wait a minute, that doesn't sound like Hazelmere!\nAre you sure you translated correctly?`],
    player => [Mood.sad, `Erm...I think so.`],
    king => [
        Mood.sad,
        `I'm sorry Traveller but this is no good. The translation must be perfect or the infomation's no use. Please come back when you know exactly what Hazelmere said.`,
    ],
];

const asks = (nth: number, isRight: boolean): DialogueTree => {
    const { right, whileRight, onceWrong } = ROUNDS[nth];
    const answer = (choice: string): DialogueTree => {
        const staysRight = isRight && choice === right;
        const goesOn = (player: Player): DialogueTree => {
            if (nth + 1 < ROUNDS.length) {
                return asks(nth + 1, staysRight);
            }
            return staysRight ? isRightlyTold(player) : isWronglyTold;
        };
        return [...(choice === NONE ? [] : [player => [Mood.neutral, SAID[choice] ?? choice]]), leadTo(goesOn)] as DialogueTree;
    };
    return [options => (isRight ? whileRight : onceWrong).flatMap(choice => [choice, answer(choice)])];
};
export const tellsWhatHeSaid = (): DialogueTree => asks(0, true);
