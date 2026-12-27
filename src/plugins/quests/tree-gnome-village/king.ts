import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { holdsCeremony } from './ceremony';
import { leadsOutFor } from './elkoy';
import { AMULET, COMPLETE, ORB, ORBS, QUEST_ID, Stage, goesFrom, loses, orbsAreBack, owns, putsOrbsBack, stageOf } from './stages';

/** King Bolren, under his tree in the middle of the maze: king_bolren.rs2. UNVERIFIED (CQ-120). */
const outToBattlefield: DialogueTree = [
    elkoy => [Mood.happy, `We're out of the maze now. Please hurry, we must have the orb if we are to survive.`],
];
const outToWarlord: DialogueTree = [elkoy => [Mood.happy, `Good luck friend.`]];

const asksForHelp = (player: Player, leadsOut: (then: DialogueTree) => void): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    bolren => [Mood.happy, `Well hello stranger.\nMy name's Bolren, I'm the king of the tree gnomes.`],
    bolren => [Mood.shock, `I'm surprised you made it in,\nmaybe I made the maze too easy.`],
    player => [Mood.neutral, `Maybe.`],
    bolren => [Mood.sad, `I'm afraid I have more serious concerns at the moment. Very serious.`],
    options => [
        `I'll leave you to it then.`,
        [player => [Mood.bored, `I'll leave you to it then.`], bolren => [Mood.neutral, `Ok, take care.`]],
        `Can I help at all?`,
        [
            player => [Mood.quiz, `Can I help at all?`],
            bolren => [Mood.happy, `I'm glad you asked.`],
            bolren => [
                Mood.sad,
                `The truth is my people are in grave danger. We have always been protected by the Spirit Tree. No creature of dark can harm us while its three orbs are in place.`,
            ],
            bolren => [
                Mood.sad,
                `We are not a violent race, but we fight when we must. Many gnomes have fallen battling the dark forces of Khazard to the North.`,
            ],
            bolren => [Mood.sad, `We became desperate,\nso we took one orb of protection to the battlefield.\nIt was a foolish move.`],
            bolren => [Mood.sad, `Khazard troops seized the orb.\nNow we are completely defenceless.`],
            player => [Mood.quiz, `How can I help?`],
            bolren => [
                Mood.neutral,
                `You would be a huge benefit on the battlefield.\nIf you would go there and try to retrieve the\norb, my people and I will be forever grateful.`,
            ],
            options => [
                `I would be glad to help.`,
                [
                    player => [Mood.neutral, `I would be glad to help.`],
                    execute(() => goesFrom(player, Stage.notStarted, Stage.started)),
                    bolren => [
                        Mood.neutral,
                        `Thank you. The battlefield is to the north of the maze. Commander Montai will inform you of their current situation.`,
                    ],
                    bolren => [Mood.sad, `That is if he's still alive.`],
                    bolren => [Mood.neutral, `My assistant shall guide you out. Good luck friend, try your best to return the orb.`],
                    execute(() => leadsOut(outToBattlefield)),
                ],
                `I'm sorry but I won't be involved.`,
                [player => [Mood.neutral, `I'm sorry but I won't be involved.`], bolren => [Mood.neutral, `Ok then, travel safe.`]],
            ],
        ],
    ],
];

const takesFirstOrb = (player: Player, leadsOut: (then: DialogueTree) => void): DialogueTree =>
    player.inventory.has(ORB)
        ? [
              player => [Mood.happy, `I have the orb.`],
              bolren => [Mood.sad, `Oh my... The misery, the horror!`],
              player => [Mood.quiz, `King Bolren, are you OK?`],
              bolren => [Mood.sad, `Thank you traveller, but it's too late. We're all doomed.`],
              player => [Mood.quiz, `What happened?`],
              bolren => [Mood.sad, `They came in the night.\nI don't know how many, but enough.`],
              player => [Mood.quiz, `Who?`],
              bolren => [Mood.sad, `Khazard troops.\nThey slaughtered anyone who got in their way.\nWomen, children, my wife.`],
              player => [Mood.sad, `I'm sorry.`],
              bolren => [Mood.sad, `They took the other orbs,\nnow we are defenceless.`],
              player => [Mood.quiz, `Where did they take them?`],
              bolren => [Mood.sad, `They headed north of the stronghold.\nA warlord carries the orbs.`],
              options => [
                  `I will find the warlord and bring back the orbs.`,
                  [
                      player => [Mood.neutral, `I will find the warlord and bring back the orbs.`],
                      bolren => [
                          Mood.neutral,
                          `You are brave,\nbut this task will be tough even for you.\nI wish you the best of luck.\nOnce again you are our only hope.`,
                      ],
                      execute(() => {
                          loses(player, ORB);
                          goesFrom(player, Stage.foundOrb, Stage.returnedOrb);
                      }),
                      bolren => [
                          Mood.neutral,
                          `I will safeguard this orb\nand pray for your safe return.\nMy assistant will guide you out.`,
                      ],
                      execute(() => leadsOut(outToWarlord)),
                  ],
                  `I'm sorry but I can't help.`,
                  [player => [Mood.neutral, `I'm sorry but I can't help.`], bolren => [Mood.sad, `I understand, this isn't your battle.`]],
              ],
          ]
        : [
              player => [Mood.neutral, `Hello Bolren.`],
              bolren => [Mood.quiz, `Do you have the orb?`],
              player => [Mood.sad, `No, I'm afraid not.`],
              bolren => [Mood.sad, `Please, we must have the orb if we are to survive.`],
          ];

const beginsCeremony = (player: Player, begins: () => void): DialogueTree => [
    player => [Mood.neutral, `Bolren, I have returned.`],
    bolren => [Mood.shock, `You made it back! Do you have the orbs?`],
    ...(player.inventory.has(ORBS)
        ? [
              player => [Mood.happy, `I have them here.`],
              bolren => [Mood.happy, `Hooray, you're amazing. I didn't think it was possible but you've saved us.`],
              bolren => [Mood.happy, `Once the orbs are replaced we will be safe once more. We must begin the ceremony immediately.`],
              player => [Mood.quiz, `What does the ceremony involve?`],
              bolren => [Mood.neutral, `The spirit tree has looked over us for centuries. Now we must pay our respects.`],
              text => `The gnomes begin to chant. Meanwhile, King Bolren holds the orbs of protection out in front of him.`,
              execute(begins),
          ]
        : [player => [Mood.neutral, `No, I'm afraid not.`], bolren => [Mood.sad, `Please, we must have the orbs if we are to survive.`]]),
];
const thanks: DialogueTree = [
    text => `The orbs of protection come to rest gently in the branches of the ancient spirit tree.`,
    bolren => [Mood.happy, `Now at last my people are safe once more.\nWe can live in peace again.`],
    player => [Mood.happy, `I'm pleased I could help.`],
    bolren => [Mood.neutral, `You are modest brave traveller.`],
    bolren => [
        Mood.happy,
        `Please, for your efforts take this amulet. It's made from the same sacred stone as the orbs of protection. It will help keep you safe on your journeys.`,
    ],
    player => [Mood.happy, `Thank you King Bolren.`],
    bolren => [
        Mood.happy,
        `The tree has many other powers, some of which I cannot reveal. As a friend of the gnome people, I can now allow you to use the tree's magic to teleport to other trees grown from related seeds.`,
    ],
];

const greetsFriend = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello again, Bolren.`],
    bolren => [Mood.happy, `Hello there. It's good to see you again.`],
    ...(owns(player, AMULET)
        ? []
        : [
              player => [Mood.sad, `I've lost my amulet.`],
              bolren => [Mood.neutral, `Oh dear. Here, take another. We truly are indebted to you.`],
              execute(() => giveOrDrop(player, { itemId: gameId(AMULET), amount: 1 })),
          ]),
];

export const talkToBolren = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    let out: DialogueTree | undefined;
    let begins = false;
    const leadsOut = (then: DialogueTree): void => {
        out = then;
    };
    const says = (): DialogueTree => {
        switch (stageOf(player)) {
            case Stage.notStarted:
                return asksForHelp(player, leadsOut);
            case Stage.started:
                return [
                    player => [Mood.neutral, `Hello Bolren.`],
                    bolren => [
                        Mood.neutral,
                        `Hello traveller, we must retrieve the orb.\nIt's being held by Khazard troops north of here.`,
                    ],
                    player => [Mood.neutral, `Ok, I'll try my best.`],
                ];
            case Stage.foundOrb:
                return takesFirstOrb(player, leadsOut);
            case Stage.returnedOrb:
                return [
                    player => [Mood.neutral, `Hello Bolren.`],
                    bolren => [Mood.sad, `The orbs are gone,\ntaken north of the battlefield by a Khazard warlord.\nWe're all doomed.`],
                ];
            case Stage.beatWarlord:
                return orbsAreBack(player)
                    ? thanks
                    : beginsCeremony(player, () => {
                          begins = true;
                      });
            case COMPLETE:
                return greetsFriend(player);
            default:
                return [
                    player => [Mood.neutral, `Hello Bolren.`],
                    bolren => [Mood.neutral, `The orb is being held at the battlefield north of the maze.`],
                ];
        }
    };
    const participants = [player, { npc, key: 'bolren' }];
    // Whoever walks off from his thanks has done it all the same, as with Lost City
    const isDone = (): void => {
        if (orbsAreBack(player) && activeWorld.playerOnline(player)) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    };
    const heardOut = await dialogue(participants, says());
    isDone();
    if (!heardOut) {
        return;
    }
    if (out) {
        await leadsOutFor(player, out);
        return;
    }
    if (!begins || !(await holdsCeremony(player, npc)) || !player.inventory.has(ORBS)) {
        return;
    }
    putsOrbsBack(player);
    await dialogue(participants, thanks);
    isDone();
};
