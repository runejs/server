import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { DOSSIER, QUEST_POINTS_NEEDED, Stage, setStage, stageOf } from './stages';

/**
 * Sir Amik Varze, leader of the White Knights, upstairs in Falador's castle, as the 2006 rework has him: the OSRS
 * wiki's transcript of the quest for every line, 2009scape's SirAmikVarzeDialogue for what it leaves out (the menu the
 * player accepts in, the reminder to read the dossier) and for the moods, 2004scape's where it has the line. He gives
 * the quest only to a player of 12 quest points (2004scape's refusal below that), hands over the dossier, gives
 * another when it is gone, and pays 2500 coins once the potion is spoilt.
 */

type Label = 'start' | 'meetsRequirements' | 'rightTime' | 'notReady';

/** Read, the dossier explodes (./dossier.ts); the player is given another until they find the secret weapon. */
const holdsDossier = (player: Player): boolean => player.inventory.has(gameId(DOSSIER)) || player.bank.has(gameId(DOSSIER));

/** The dossier's own words, a box each when there is no room for another one (the transcript's). */
const selfDestructing = (count: number): string => `Infiltrate fortress... sabotage secret weapon... self destruct in ${count}...`;

const parts = (player: Player): Parts<Label> => ({
    start: goTo => [
        amik => [Mood.quiz, `I am the leader of the White Knights of Falador. Why do you seek my audience?`],
        options => [
            `I seek a quest!`,
            [
                player => [Mood.neutral, `I seek a quest.`],
                // Below 12 quest points 2004scape's refusal: the rework's is not known (2009scape says only "I don't
                // I'm just looking around.", without the menu)
                ...(player.getQuestPoints() < QUEST_POINTS_NEEDED
                    ? [
                          amik => [
                              Mood.neutral,
                              // UNVERIFIED (CQ-13): 2004scape's refusal and message, from before the August 2006 rework. 2009scape
                              // never offers the quest: the player only says "I don't, I'm just looking around."
                              `Well I do have a task, but it is very dangerous and it's critical to us that no mistakes are made. I couldn't possibly let an unexperienced quester like yourself go.`,
                          ],
                          execute(() => player.sendMessage(`You need at least 12 quest points before you may attempt this quest.`)),
                      ]
                    : [goTo('meetsRequirements')]),
            ],
            `I don't, I'm just looking around.`,
            [player => [Mood.neutral, `I don't, I'm just looking around.`], amik => [Mood.scared, `Ok. Please don't break anything.`]],
        ],
    ],
    meetsRequirements: goTo => [
        amik => [
            Mood.neutral,
            `Well, I need some spy work doing but it's quite dangerous. It will involve going into the Black Knights' fortress.`,
        ],
        options => [
            `I laugh in the face of danger!`,
            [
                player => [Mood.happy, `I laugh in the face of danger!`],
                amik => [Mood.neutral, `Well that's good. Don't get too overconfident though.`],
                goTo('rightTime'),
            ],
            `I go and cower in a corner at the first sign of danger!`,
            [
                player => [Mood.quiz, `I go and cower in a corner at the first sign of danger!`],
                amik => [Mood.shock, `Err....`],
                amik => [Mood.confused, `Well.`],
                amik => [Mood.quiz, `I... suppose spy work DOES involve a little hiding in corners.`],
                options => [
                    `Oh. I suppose I'll give it a go then.`,
                    [player => [Mood.happy, `Oh. I suppose I'll give it a go then.`], goTo('rightTime')],
                    `No, I'm not ready to do that.`,
                    [goTo('notReady')],
                ],
            ],
        ],
    ],
    rightTime: goTo => [
        amik => [
            Mood.neutral,
            `You've come along at just the right time actually. All of my knights are already known to the Black Knights.`,
        ],
        amik => [Mood.sad, `Subtlety isn't exactly our strong point.`],
        player => [Mood.quiz, `Can't you just take your White Knights' armour off? They wouldn't recognise you then!`],
        amik => [
            Mood.neutral,
            `I am afraid our charter prevents us using espionage in any form, that is the domain of the Temple Knights.`,
        ],
        player => [Mood.quiz, `Temple Knights? Who are they?`],
        amik => [Mood.neutral, `That information is classified. I am forbidden to share it with outsiders.`],
        player => [Mood.quiz, `So... what do you need doing?`],
        amik => [
            Mood.angry,
            `Well, the Black Knights have started making strange threats to us; demanding large amounts of money and land, and threatening to invade Falador if we don't pay them.`,
        ],
        amik => [Mood.neutral, `Now, NORMALLY this wouldn't be a problem...`],
        amik => [Mood.angry, `But they claim to have a powerful new secret weapon.`],
        amik => [
            Mood.neutral,
            `Your mission, should you decide to accept it, is to infiltrate their fortress, find out what their secret weapon is, and then sabotage it.`,
        ],
        // The two answers as on cbJE-AjhON4 (28 February 2007, 1:08) and vNPISjaWfvQ (23 November 2007, 0:28), not under OSRS's "Start the ... quest?"
        options => [
            `Ok, I'll do my best.`,
            [
                player => [Mood.neutral, `Ok, I'll do my best.`],
                amik => [
                    Mood.neutral,
                    `Good luck! Let me know how you get on. Here's the dossier for the case, I've already given you the details.`,
                ],
                ...(player.inventory.hasSpace()
                    ? [
                          execute(() => {
                              player.giveItem(gameId(DOSSIER));
                              setStage(player, Stage.started);
                          }),
                      ]
                    : [
                          amik => [
                              Mood.neutral,
                              `Oh. You don't appear to have any room for the dossier in your inventory. Come back when you do.`,
                          ],
                      ]),
            ],
            `No, I'm not ready to do that.`,
            [goTo('notReady')],
        ],
    ],
    notReady: () => [
        player => [Mood.sad, `No, I'm not ready to do that.`],
        amik => [Mood.neutral, `Come see me again if you change your mind.`],
    ],
});

/** Still looking for the secret weapon: kept at it, and given the dossier again when it is gone. */
const stillLooking = (player: Player): DialogueTree => [
    amik => [Mood.quiz, `How's the mission going?`],
    player => [Mood.sad, `I haven't managed to find what the secret weapon is yet...`],
    amik => [Mood.neutral, `Well, keep at it! Falador's future is at stake!`],
    ...(holdsDossier(player)
        ? // UNVERIFIED (MR-94): 2009scape's words alone. A film would settle it.
          [amik => [Mood.neutral, `Don't forget to read that dossier of information I gave you.`]]
        : [
              amik => [Mood.neutral, `Here's the dossier on the case.`],
              ...(player.inventory.hasSpace()
                  ? [execute(() => player.giveItem(gameId(DOSSIER)))]
                  : [3, 2, 1].map(count => text => selfDestructing(count))),
          ]),
];

const foundIt: DialogueTree = [
    amik => [Mood.quiz, `How's the mission going?`],
    player => [Mood.neutral, `I've found out what the Black Knight's secret weapon is. It's a potion of invincibility.`],
    amik => [
        Mood.angry,
        `A potion of invincibility? That is grave news indeed. If you can sabotage it somehow, you will be very well paid.`,
    ],
    player => [Mood.quiz, `So when I finish this mission for you can I be a white knight? Can I wear your armour too?`],
    amik => [
        Mood.neutral,
        `I am afraid I cannot authorise you to become a white knight unless under a situation of dire circumstance. Assisting us on a freelance basis will be well worth your time however and you will have my personal gratitude.`,
    ],
    player => [Mood.sad, `I can't buy stuff with personal gratitude though...`],
    amik => [Mood.neutral, `There is of course also the financial recompense as I said.`],
    player => [Mood.happy, `Ok! I'll get on to sabotaging that potion.`],
];

const reward = (player: Player): DialogueTree => [
    player => [
        Mood.happy,
        `I have ruined the Black Knights' invincibility potion. That should put a stop to your problem and an end to their little schemes.`,
    ],
    amik => [
        Mood.neutral,
        `Yes, we have just received a message from the Black Knights saying they withdraw their demands, which would seem to confirm your story.`,
    ],
    player => [Mood.quiz, `Now I believe there was some talk of a cash reward...`],
    amik => [Mood.happy, `Absolutely right. Please accept this reward.`],
    text => `Sir Amik hands you 2500 coins.`,
    // The quest's completion pays the coins (stages.ts payReward), as 2009scape adds them after the box
    execute(() => setStage(player, 'complete')),
];

const finished: DialogueTree = [player => [Mood.happy, `Hello Sir Amik.`], amik => [Mood.happy, `Hello, friend!`]];

export const talkToSirAmik: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'amik' }];
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        await converse(participants, parts(player), 'start');
        return;
    }
    if (stage === 'complete') {
        await dialogue(participants, finished);
    } else if (stage === Stage.started) {
        await dialogue(participants, stillLooking(player));
    } else if (stage === Stage.heardPlan) {
        await dialogue(participants, foundIt);
    } else {
        await dialogue(participants, reward(player));
    }
};
