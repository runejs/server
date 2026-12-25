import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, lightSegments, whenTabOpened } from './instructions';
import { Step, tutorialStep } from './progress';
import { type Participants, hearAgain } from './recap';

/**
 * Brother Brace, in the chapel, on prayer and on friends: his lines in turn are word for word from a video of April 2007
 * (research/TUTORIAL-2006.md); the faces and workings are Lost City 377's brother_brace.rs2.
 */
// UNVERIFIED (MT-13): what he says out of turn, and the words that open each thing he goes over again, are on no video.
// They are Lost City's, from before the tutorial was rewritten in October 2006; what follows them is what he said the first
// time. A video would settle it.
const PRAYERS = [
    brace => [
        Mood.neutral,
        `Active prayers will drain your Prayer Points, which you can recharge by finding an altar or other holy spot and praying there.`,
    ],
    brace => [
        Mood.neutral,
        `As you noticed, most enemies will drop bones when defeated. Burying bones by clicking them in your inventory, will gain you Prayer experience.`,
    ],
];
const LISTS = [
    brace => [
        Mood.neutral,
        `You remove people from the lists in the same way. If you add someone to your ignore list they will not be able to talk to you or send any form of message to you.`,
    ],
    brace => [
        Mood.neutral,
        `Your friends list shows the online status of your friends. Friends in red are offline, friends in green are online and on the same server and friends in yellow are online, but on a different server.`,
    ],
];
const RECAP: Record<string, DialogueTree> = {
    'Tell me about Prayers again.': [
        brace => [
            Mood.neutral,
            `Ah, yes, your Prayer list. Prayers can help a lot in combat. Click on the prayer you wish to use to activate it, and click it again to deactivate it.`,
        ],
        ...PRAYERS,
    ],
    'Tell me about my Friends List again': [
        brace => [
            Mood.neutral,
            `Your friends and ignore lists, yes... I'll tell you a little about each. You can add people to either list by clicking the add button then typing their name into the box that appears.`,
        ],
        ...LISTS,
    ],
};

whenTabOpened(Step.openPrayer, player => goToTutorialStep(player, Step.prayerOpened));
whenTabOpened(Step.openFriends, player => goToTutorialStep(player, Step.openIgnore));
whenTabOpened(Step.openIgnore, player => goToTutorialStep(player, Step.ignoreOpened));

/** What he says at a step of his lessons, and the step it leads to if it does. */
const lessonAt = (step: number, name: string): { talk: DialogueTree; next?: number } | null => {
    switch (step) {
        case Step.findChapel:
            return {
                talk: [
                    player => [Mood.neutral, `Good day, brother, my name's ${name}.`],
                    brace => [Mood.neutral, `Hello, ${name}. I'm Brother Brace. I'm here to tell you all about Prayer.`],
                ],
                next: Step.openPrayer,
            };
        case Step.openPrayer:
        case Step.openFriends:
        case Step.openIgnore:
            return { talk: [brace => [Mood.neutral, `You should open the indicated menu to continue.`]] };
        case Step.prayerOpened:
            return {
                talk: [
                    brace => [
                        Mood.neutral,
                        `This is your Prayer list. Prayers can help a lot in combat. Click on the prayer you wish to use to activate it, and click it again to deactivate it.`,
                    ],
                    ...PRAYERS,
                    brace => [
                        Mood.neutral,
                        `I'm also the community officer 'round here, so it's my job to tell you about your friends and ignore list.`,
                    ],
                ],
                next: Step.openFriends,
            };
        case Step.ignoreOpened:
            return {
                talk: [
                    brace => [
                        Mood.neutral,
                        `Good. Now you have both menus open I'll tell you a little about each. You can add people to either list by clicking the add button then typing their name into the box that appears.`,
                    ],
                    ...LISTS,
                    player => [Mood.quiz, `Are there rules on in-game behaviour?`],
                    brace => [
                        Mood.neutral,
                        `Yes, you should read the rules of conduct on the website to make sure you do nothing to get yourself banned.`,
                    ],
                    brace => [
                        Mood.neutral,
                        `But in general, always try to be courteous to other players - remember the people in the game are real people with real feelings.`,
                    ],
                    brace => [
                        Mood.neutral,
                        `If you go 'round being abusive or causing trouble your character could end up being the one in trouble.`,
                    ],
                    player => [Mood.neutral, `Okay, thanks, I'll bear that in mind.`],
                ],
                next: Step.chapelDone,
            };
        default:
            return null;
    }
};

export const talkToBrotherBrace: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'brace' }];
    const step = tutorialStep(player)!;
    if (step < Step.findChapel) {
        return;
    }
    const lesson = lessonAt(step, player.username);
    if (lesson) {
        if (step === Step.ignoreOpened) {
            // Lit as he begins on the two lists, as on film
            lightSegments(player, 16);
        }
        if ((await dialogue(participants, lesson.talk)) && lesson.next !== undefined) {
            goToTutorialStep(player, lesson.next);
        }
        return;
    }
    if (!(await dialogue(participants, [brace => [Mood.neutral, `Peace be with you, my child.`]]))) {
        return;
    }
    const enough: [string, DialogueTree] = [
        `Nope, I'm ready to move on!`,
        [player => [Mood.neutral, `Nope, I'm ready to move on!`], brace => [Mood.neutral, `Ok then, ${player.username}.`]],
    ];
    while (await hearAgain(participants, RECAP, enough)) {
        // Until they are ready to move on
    }
};
