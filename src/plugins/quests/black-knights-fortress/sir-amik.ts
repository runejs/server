import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_POINTS_NEEDED, Stage, setStage, stageOf } from './stages';

/**
 * Sir Amik Varze, leader of the White Knights, upstairs in Falador's castle: 2004scape's sir_amik_varze.rs2. He gives
 * the quest only to a player of 12 quest points, and pays 2500 coins once the potion is spoilt.
 */

type Label = 'start' | 'meetsRequirements' | 'rightTime';

const parts = (player: Player): Parts<Label> => ({
    start: goTo => [
        amik => [Mood.quiz, `I am the leader of the White Knights of Falador. Why do you seek my audience?`],
        options => [
            `I seek a quest!`,
            [
                player => [Mood.neutral, `I seek a quest.`],
                ...(player.getQuestPoints() < QUEST_POINTS_NEEDED
                    ? [
                          amik => [
                              Mood.neutral,
                              `Well I do have a task, but it is very dangerous and it's critical to us that no mistakes are made. I couldn't possibly let an unexperienced quester like yourself go.`,
                          ],
                          execute(() => player.sendMessage(`You need at least 12 quest points before you may attempt this quest.`)),
                      ]
                    : [goTo('meetsRequirements')]),
            ],
            `I don't, I'm just looking around.`,
            [player => [Mood.neutral, `I don't, I'm just looking around.`], amik => [Mood.neutral, `Ok, don't break anything.`]],
        ],
    ],
    meetsRequirements: goTo => [
        amik => [
            Mood.neutral,
            `Well, I need some spy work doing. It's quite dangerous. You will need to go into the Black Knight's fortress.`,
        ],
        options => [
            `I laugh in the face of danger!`,
            [
                player => [Mood.happy, `I laugh in the face of danger.`],
                amik => [Mood.neutral, `Well that's good. Don't get too overconfident though.`],
                goTo('rightTime'),
            ],
            `I go and cower in a corner at the first sign of danger!`,
            [
                player => [Mood.quiz, `I go and cower in a corner at the first sign of danger!`],
                amik => [Mood.shock, `Err...`],
                amik => [Mood.confused, `Well.`],
                amik => [Mood.quiz, `Spy work does involve a little hiding in corners I suppose.`],
                options => [
                    `Oh, I suppose I'll give it a go then.`,
                    // 2004scape has the player say nothing for this one, straight on to Sir Amik
                    [goTo('rightTime')],
                    `No, I'm not convinced.`,
                    [player => [Mood.neutral, `No, I'm not convinced.`]],
                ],
            ],
        ],
    ],
    rightTime: () => [
        amik => [Mood.neutral, `You've come along just right actually. All of my knights are already known to the Black Knights.`],
        amik => [Mood.sad, `Subtlety isn't exactly our strong point.`],
        player => [Mood.quiz, `So what needs doing?`],
        amik => [
            Mood.angry,
            `Well the Black Knights have started making strange threats to us. Demanding large amounts of money and land, and threatening to invade Falador if we don't pay.`,
        ],
        amik => [Mood.neutral, `Now normally this wouldn't be a problem.`],
        amik => [Mood.angry, `But they claim to have a powerful new secret weapon.`],
        amik => [
            Mood.neutral,
            `What I want you to do is get inside their fortress. Find out what their secret weapon is. And then sabotage it. You will be well paid.`,
        ],
        player => [Mood.neutral, `Ok, I'll give it a try.`],
        execute(() => setStage(player, Stage.started)),
    ],
});

const inProgress = (player: Player, stage: number): DialogueTree => {
    if (stage === Stage.started) {
        return [
            amik => [Mood.quiz, `How's the mission going?`],
            player => [Mood.sad, `I haven't managed to find what the secret weapon is yet.`],
        ];
    }
    if (stage === Stage.heardPlan) {
        return [
            amik => [Mood.quiz, `How's the mission going?`],
            player => [Mood.neutral, `I've found out what the Black Knight's secret weapon is. It's a potion of invincibility.`],
            amik => [Mood.angry, `That is bad news. If you can sabotage it somehow, you will be paid well.`],
        ];
    }
    return [
        player => [Mood.happy, `I have ruined the Black Knight's invincibility potion. That should put a stop to your problem.`],
        amik => [
            Mood.neutral,
            `Yes we have just received a message from the Black Knights saying they withdraw their demands. Which confirms your story.`,
        ],
        player => [Mood.quiz, `You said you were going to pay me.`],
        amik => [Mood.happy, `Yes, that's right.`],
        execute(() => setStage(player, 'complete')),
    ];
};

const finished: DialogueTree = [player => [Mood.happy, `Hello Sir Amik.`], amik => [Mood.happy, `Hello, friend!`]];

export const talkToSirAmik: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'amik' }];
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        await converse(participants, parts(player), 'start');
        return;
    }
    await dialogue(participants, stage === 'complete' ? finished : inProgress(player, stage));
};
