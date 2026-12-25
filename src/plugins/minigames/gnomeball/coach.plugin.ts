import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The gnomeball coach, there since 24 October 2005, who has a word on the game's history, its tactics and its fame, and after each
 * asks what else. The words are the OSRS wiki's Transcript:Gnome Coach (rev 14631087).
 */
// UNVERIFIED (MT-57): the faces, by the words. A recording would settle them.
interface Subject {
    option: string;
    says: DialogueTree;
    answers?: Record<string, DialogueTree>;
}

const OPENING: DialogueTree = [
    coach => [Mood.angry, `Run faster! Faster!`],
    player => [Mood.quiz, `Excuse me?`],
    coach => [Mood.neutral, `Oh, sorry, I didn't notice you there.`],
    player => [Mood.quiz, `I take it you're a coach?`],
    coach => [Mood.angry, `That I am. Now get to the point, I'm very busy!`],
];

const SUBJECTS: Subject[] = [
    {
        option: `What's the History of Gnome ball?`,
        says: [player => [Mood.quiz, `What's the history of Gnome ball?`], coach => [Mood.neutral, `Be more precise, stranger.`]],
        answers: {
            [`How did it all start?`]: [
                player => [Mood.quiz, `How did it all start?`],
                coach => [Mood.neutral, `Strangely enough, by accident.`],
                player => [Mood.quiz, `Accident?`],
                coach => [Mood.angry, `Don't interrupt!`],
                player => [Mood.neutral, `Sorry.`],
                coach => [
                    Mood.neutral,
                    `A great many years ago, before I was even born, there were two young Gnomes. Brothers to be exact.`,
                ],
                coach => [
                    Mood.neutral,
                    `They were always arguing with each other over the most trivial things - who was the faster runner or who was the tallest.`,
                ],
                coach => [Mood.neutral, `One day they were up at the swamp throwing stones at the toads.`],
                player => [Mood.neutral, `As you do.`],
                coach => [Mood.quiz, `Yep. You know nothing tastes better than toasted toad?`],
                player => [Mood.neutral, `Oh, I'm sure`],
                coach => [
                    Mood.neutral,
                    `Anyway, they decided to compete to see who could kill the most toads. This gradually became a daily game, to which they invited friends and family to join in.`,
                ],
                coach => [Mood.neutral, `It all evolved from there. Creating a playing arena, making up teams and leagues.`],
                player => [Mood.neutral, `Interesting.`],
                coach => [Mood.quiz, `Anything else?`],
            ],
            [`What is the ball made from?`]: [
                player => [Mood.quiz, `What is the ball made from?`],
                coach => [Mood.neutral, `Toads of course`],
                player => [Mood.quiz, `Toads?`],
                coach => [
                    Mood.neutral,
                    `What with the swamp nearby, and their robust skin, there is nothing better to stretch over some common sand.`,
                ],
                player => [Mood.neutral, `I'd never have guessed.`],
                coach => [Mood.angry, `Well, of course. You humans know nothing!`],
                coach => [Mood.quiz, `Anything else?`],
            ],
            [`Those nets are strange.`]: [
                player => [Mood.neutral, `Those nets are strange.`],
                coach => [Mood.neutral, `Ah, made from the finest thread in all the land.`],
                player => [Mood.quiz, `And that is?`],
                coach => [Mood.neutral, `Gnome hair.`],
                player => [Mood.quiz, `You're kidding, right?`],
                coach => [Mood.neutral, `I have no time for jokes. It's a serious matter, we go through plenty of nets every day.`],
                player => [Mood.quiz, `So that's why you don't see many Gnomes with long hair?`],
                coach => [Mood.neutral, `Exactly.`],
                player => [Mood.neutral, `The world makes sense at last.`],
                coach => [Mood.quiz, `Anything else?`],
            ],
        },
    },
    {
        option: `Are there any special tactics?`,
        says: [player => [Mood.quiz, `Are there any special tactics?`], coach => [Mood.quiz, `Well of course, like what?`]],
        answers: {
            [`How about in passing?`]: [
                player => [Mood.quiz, `How about passing?`],
                coach => [Mood.neutral, `There's the good old one-two tactic.`],
                player => [Mood.quiz, `And that is?`],
                coach => [
                    Mood.neutral,
                    `You don't know anything do you? You pass the ball onto a team mate, giving him all the attention of your opposition, and giving you the chance to run further ahead.`,
                ],
                player => [Mood.quiz, `Then what?`],
                coach => [
                    Mood.neutral,
                    `Well, he passes back to you and you've made an advantage. It's useful in a variety of situations!`,
                ],
                player => [Mood.neutral, `I'll remember that one.`],
                coach => [Mood.quiz, `Anything else?`],
            ],
            [`How about teamwork?`]: [
                player => [Mood.quiz, `How about teamwork?`],
                coach => [
                    Mood.neutral,
                    `Well, don't forget that you can block the opposition whilst a team mate has the ball. Very useful if you want to stop or slow down anyone approaching him.`,
                ],
                player => [Mood.neutral, `Block for team mates. Got it.`],
                coach => [Mood.quiz, `Anything else?`],
            ],
            [`What about my personal physique?`]: [
                player => [Mood.quiz, `What about my personal physique?`],
                coach => [Mood.neutral, `You'd look better if you were shorter.`],
                player => [Mood.neutral, `I meant in regards to scoring more goals!`],
                coach => [
                    Mood.neutral,
                    `I see. Your agility is important if you want to avoid being tackled, so that would be a good attribute to improve. Also many Gnomes say that being able to attack well with a ranged weapon makes you better at scoring goals.`,
                ],
                player => [Mood.neutral, `I suppose I should go away and work on those skills.`],
                coach => [
                    Mood.neutral,
                    `Yes, although playing the game itself will improve these skills too. Also you should remember that your distance from the goal affects your chance of scoring, so get close enough and your ranged ability won't matter as much.`,
                ],
            ],
            [`Any information would be appreciated!`]: [
                player => [Mood.neutral, `Any information would be appreciated!`],
                coach => [Mood.quiz, `Hmm, some general facts?`],
                player => [Mood.neutral, `Please!`],
                coach => [Mood.quiz, `OK. Have you noticed the different colour clothes for your opposing Gnomes?`],
                player => [Mood.neutral, `Nope.`],
                coach => [
                    Mood.neutral,
                    `The colours correspond to their skill level. The red ones are the professionals. They've been playing since before you were born! The orange ones are in the middle of their careers, whereas the yellow players know very little. Just like you!`,
                ],
                player => [Mood.quiz, `Thanks... Anything else?`],
                coach => [
                    Mood.neutral,
                    `It's always good to get a group of friends to play with you. That way you can score goals more easily, and if you take it in turns to score the goals you'll all reap the rewards.`,
                ],
            ],
        },
    },
    {
        option: `Does the game bring fame?`,
        says: [
            player => [Mood.quiz, `Does the game bring fame?`],
            coach => [Mood.quiz, `You mean you've never heard of Speedy Sam The Striker or Norda 'Steal Arms' van Druman?`],
            player => [Mood.neutral, `Afraid not.`],
            coach => [Mood.quiz, `Not even Great Thunder Legs MacKnee?`],
            player => [Mood.neutral, `Nope.`],
            coach => [Mood.neutral, `Well, they're all richer than you'll ever be!`],
            player => [Mood.neutral, `Good for them.`],
            coach => [Mood.quiz, `Indeed, anything else?`],
        ],
    },
];

const GOODBYE: DialogueTree = [
    player => [Mood.neutral, `Yawn.`],
    coach => [Mood.quiz, `I beg your pardon?`],
    player => [Mood.neutral, `Erm... thanks, catch you later.`],
];

const talk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const participants = [player, { npc, key: 'coach' }];
    let opening = OPENING;
    for (;;) {
        let goesOn = false;
        const again = execute(() => (goesOn = true));
        const heard = await dialogue(participants, [
            ...opening,
            options => [
                ...SUBJECTS.flatMap(({ option, says, answers }): (string | DialogueTree)[] => [
                    option,
                    [
                        ...says,
                        ...(answers
                            ? [options => Object.entries(answers).flatMap(([asked, answer]) => [asked, [...answer, again]])]
                            : [again]),
                    ],
                ]),
                `Yawn`,
                GOODBYE,
            ],
        ]);
        if (!heard || !goesOn) {
            return;
        }
        opening = [];
    }
};

export default {
    pluginId: 'rs:gnomeball_coach',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:coach', options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk }],
} as ContentPlugin;
