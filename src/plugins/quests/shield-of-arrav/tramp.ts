import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, takeItems } from '@plugins/travel/fare';
import { BlackArm, COINS, gangsOf, isBlackArm, isPhoenix, setBlackArm } from './stages';

/**
 * Charlie, the tramp by the Black Arm Gang's alley: 377's tramp.rs2 (tramppg). He begs, and points a player who asks
 * to Katrine, which starts the Black Arm route; a Phoenix he sends looking for someone who is not one.
 */
// His begging and the answers to it are OSRS recording 1663's, ticks 8845 to 8917, word for word.
// UNVERIFIED (CQ-34): what he says of the alley and of joining: Lost City 377's shorter lines. A video of 19 November 2007
// (iWb7Oj_H8bs, 3:38) and recording 1663 (tick 9115) have longer ones, but with them the curator hands out half
// certificates, which the 435 cache does not have: the quest was changed after it. A video of 2006 would settle it.

const phoenixMember: DialogueTree = [
    tramp => [Mood.neutral, `No. You're a collaborator with the Phoenix Gang. There's no way they'll let you join now.`],
    options => [
        `How did you know I was in the Phoenix Gang?`,
        [
            player => [Mood.quiz, `How did YOU know I was in the Phoenix Gang?`],
            // 377 keeps the line's missing full stop
            tramp => [
                Mood.neutral,
                `In my current profession I spend a lot of time on the streets and you hear these sorta things sometimes`,
            ],
        ],
        `Any ideas how I could get in there then?`,
        [
            player => [Mood.quiz, `Any ideas how I could get in there then?`],
            tramp => [Mood.neutral, `Hmmm. I dunno.`],
            tramp => [
                Mood.neutral,
                `Your best bet would probably be to find someone else... Someone who ISN'T a member of the Phoenix Gang, and get them to infiltrate the ranks of the Black Arm Gang for you.`,
            ],
            tramp => [Mood.neutral, `If you find someone like that, tell 'em to come to me first.`],
            options => [
                `Ok. Good plan!`,
                [player => [Mood.happy, `Ok. Good plan!`]],
                `Like who?`,
                [
                    player => [Mood.quiz, `Like who?`],
                    tramp => [
                        Mood.neutral,
                        `There's plenty of other adventurers about besides yourself. I'm sure if you asked one of them nicely they would help you.`,
                    ],
                ],
            ],
        ],
    ],
];

const letMeJoin = (player: Player): DialogueTree => {
    if (isBlackArm(player)) {
        return [tramp => [Mood.confused, `I was under the impression you were already a member...`]];
    }
    if (isPhoenix(player)) {
        return phoenixMember;
    }
    return [
        execute(() => {
            if (gangsOf(player).blackArm === BlackArm.notStarted) {
                setBlackArm(player, BlackArm.started);
            }
        }),
        tramp => [Mood.neutral, `You never know. You'll find a lady down there called Katrine. Speak to her.`],
        tramp => [Mood.neutral, `But don't upset her, she's pretty dangerous.`],
    ];
};

const tree = (player: Player): DialogueTree => [
    tramp => [Mood.sad, `Spare some change guv?`],
    options => [
        `Sorry, I haven't got any.`,
        [player => [Mood.sad, `Sorry, I haven't got any.`], tramp => [Mood.sad, `Thanks anyway.`]],
        `Go get a job!`,
        [player => [Mood.angry, `Go get a job!`], tramp => [Mood.angry, `You startin? I hope your nose falls off!`]],
        `Ok. Here you go.`,
        coinsHeld(player) === 0
            ? [
                  player => [Mood.happy, `Ok. Here you go.`],
                  player => [Mood.sad, `Oh wait. I haven't got any, sorry.`],
                  tramp => [Mood.sad, `Thanks anyway.`],
              ]
            : [
                  player => [Mood.happy, `Ok. Here you go.`],
                  execute(() => takeItems(player, gameId(COINS), 1)),
                  tramp => [Mood.happy, `Hey, thanks a lot!`],
                  options => [
                      `No problem.`,
                      [player => [Mood.neutral, `No problem.`]],
                      `Don't I get some sort of quest hint or something now?`,
                      [
                          player => [Mood.quiz, `So...don't I get some sort of quest hint or something now?`],
                          tramp => [Mood.sad, `No, that's not why I'm asking for money. I just need to eat...`],
                      ],
                  ],
              ],
        `Is there anything down this alleyway?`,
        [
            player => [Mood.quiz, `Is there anything down this alleyway?`],
            tramp => [Mood.neutral, `Yes, there is actually. A notorious gang of thieves and hoodlums, called the Black Arm Gang.`],
            options => [
                `Thanks for the warning!`,
                [player => [Mood.happy, `Thanks for the warning!`], tramp => [Mood.happy, `Don't worry about it.`]],
                `Do you think they would let me join?`,
                [player => [Mood.quiz, `Do you think they would let me join?`], ...letMeJoin(player)],
            ],
        ],
    ],
];

export const talkToTramp: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'tramp' }], tree(player));
};
