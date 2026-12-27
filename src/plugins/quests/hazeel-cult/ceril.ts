import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { ARMOUR, CERIL, COINS, COMPLETE, GUARD, JONES, QUEST_ID, Stage, goesFrom, isForHazeel, stageOf } from './stages';

/**
 * Sir Ceril Carnillean, who will have his armour back: ceril_carnillean.rs2, and the cupboard's end from quest_hazeelcult.rs2. The words are in the two
 * later games' transcripts too, so of August 2007 at the latest, but for four lines; the faces are Lost City's.
 */
const WITHIN_REACH = 6;
const nearby = (player: Player, key: string): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(player.position, WITHIN_REACH * 2 + 1, player.instance.instanceId)
        .filter(npc => npc.key === key && npc.exists)
        .sort((one, other) => one.position.distanceBetween(player.position) - other.position.distanceBetween(player.position))[0];

const isRobbed = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    ceril => [Mood.angry, `Blooming, thieving, weirdo cultists! Why don't they leave me alone? String 'em all up, that's what I say!`],
    options => [
        `What's wrong?`,
        [
            player => [Mood.quiz, `What's wrong?`],
            ceril => [Mood.angry, `It's those blooming cultists from the forest! Those freaks keep breaking into my house!`],
            player => [Mood.quiz, `Have they taken much?`],
            ceril => [
                Mood.angry,
                // UNVERIFIED (CQ-121): RuneScape's transcript (Old School's quest is a later one); Lost City 377 has "four more times"
                `They first broke in months ago and stole a suit of armour. The strange thing is that they've broken in four times since but taken nothing.`,
            ],
            player => [Mood.quiz, `And you are...?`],
            ceril => [
                Mood.angry,
                `Why, I am Sir Ceril Carnillean! We really are quite a famous bloodline... who've played a vital role in the politics of Ardougne for many generations.`,
            ],
            ceril => [
                Mood.angry,
                `Perhaps you would be able to assist me in returning the stolen armour? For a modest cash reward of course!`,
            ],
            options => [
                `No thanks. I've got other plans.`,
                [
                    player => [Mood.neutral, `No thanks. I've got other plans.`],
                    ceril => [Mood.angry, `Well no wonder I'm the one with the big house and you're the one on the streets.`],
                ],
                `Yes, of course, I'd be happy to help.`,
                [
                    player => [Mood.neutral, `Yes, of course, I'd be happy to help.`],
                    ceril => [
                        Mood.neutral,
                        `That's very noble of you sirrah! I caught a glimpse of the thieves leaving but due to... uh.. yeah, my cold I was unable to give chase.`,
                    ],
                    ceril => [
                        Mood.neutral,
                        `They're some kind of crazy cult who dress all in black, and hang out near the cave entrance in the forest south of here.`,
                    ],
                    player => [Mood.quiz, `How do you know that?`],
                    ceril => [
                        Mood.neutral,
                        `My old butler, Higson, once followed them to their hideout there. Unfortunately the next night he died in his sleep.`,
                    ],
                    player => [Mood.shock, `That's awful!`],
                    execute(() => goesFrom(player, Stage.notStarted, Stage.started)),
                    ceril => [Mood.neutral, `No, it's ok. A replacement arrived the next day. He's been great - cooks an excellent broth!`],
                    player => [Mood.neutral, `Ok. I'll see what I can do.`],
                ],
            ],
        ],
        `You probably deserve it.`,
        [
            player => [Mood.neutral, `You probably deserve it.`],
            ceril => [Mood.angry, `And who are YOU to judge ME? Hmmm. You look like a peasant anyway. I'm wasting my time talking to you.`],
        ],
        `You seem uptight, I'll leave you alone.`,
        [
            player => [Mood.neutral, `You seem uptight. I'll leave you alone.`],
            ceril => [Mood.neutral, `Yes, I doubt you could help anyway.`],
        ],
    ],
];

const has = (player: Player): boolean => player.inventory.has(ARMOUR) || player.isItemEquipped(ARMOUR);
const givesArmour = (player: Player): boolean => {
    if (player.removeFirstItem(ARMOUR) !== -1) {
        return true;
    }
    const slot = player.equipment.findIndex(gameId(ARMOUR));
    return slot !== -1 && !!player.equipment.remove(slot);
};

const says = (player: Player): DialogueTree => {
    const forHazeel = isForHazeel(player);
    switch (stageOf(player)) {
        case Stage.notStarted:
            return isRobbed(player);
        case Stage.tookSide:
            return forHazeel
                ? [
                      ceril => [Mood.quiz, `Have you had any luck yet?`],
                      player => [Mood.neutral, `I'm afraid not Ceril.`],
                      ceril => [
                          Mood.angry,
                          `That's SIR Ceril you blooming scoundrel! Show respect when addressing someone of my rank! It's strange you haven't recovered it yet though as Jones seemed quite sure of their location.`,
                      ],
                      player => [Mood.neutral, `Yeah, well, just unlucky I guess.`],
                  ]
                : [
                      ceril => [Mood.quiz, `Have you had any luck yet?`],
                      player => [Mood.neutral, `Hello Ceril. Yes, I found their hideout.`],
                      ceril => [Mood.happy, `SIR Ceril to you. But good work there! BLOOMING good work! Hand over the armour then.`],
                      player => [
                          Mood.confused,
                          `Uh... yeah... about that... I interrogated a cult member at the hideout's entrance, but he managed to escape into the sewer system.`,
                      ],
                      player => [
                          Mood.neutral,
                          `Seems they have some sort of grievance against you and your family. Something about some guy called Hazeel?`,
                      ],
                      ceril => [Mood.confused, `Hazeel? Uh... umm... err.. hmmmm.`],
                      ceril => [
                          Mood.angry,
                          `Nope, they're obviously a bunch of blooming loonies! Go find them and bring me back my blooming armour! Nobody steals from Sir Ceril Carnillean!!!`,
                      ],
                  ];
        case Stage.pouredPoison:
            return [
                player => [Mood.neutral, `Hello again.`],
                ceril => [
                    Mood.sad,
                    `Oh.. the inhumanity... the cruelty.. the misery... the pain... my son is a good boy, really, but how could he give his dinner to Scruffy without having the servants test it for poison first? How? How could he be so`,
                ],
                ceril => [Mood.sad, `thoughtless and careless? He knows we are all under threat!`],
                player => [Mood.quiz, `Scruffy?`],
                ceril => [
                    Mood.sad,
                    `He's been with our family for twenty years... that's 140 in dog years! The poor dog... what did HE ever do to deserve such a fate???`,
                ],
                player => [Mood.quiz, `Your DOG got poisoned???`],
                player => [Mood.angry, `That's not right.`],
                ceril => [
                    Mood.angry,
                    `I agree! I hope whichever evildoer is responsible gets the full weight of the law brought upon them!`,
                ],
                player => [Mood.confused, `Uh.... yeah... me too.`],
            ];
        case Stage.didTask:
            return forHazeel
                ? [
                      player => [Mood.neutral, `Ceril. How are you?`],
                      ceril => [
                          Mood.sad,
                          `Oh cruel world! Scruffy... I knew you well... I... just... don't think I can... go on without...`,
                      ],
                      text => `Sir Ceril breaks down into tears.`,
                      player => [Mood.angry, `Loosen up already. It was only a DOG.`],
                  ]
                : [
                      player => [Mood.neutral, `Ceril. How are you?`],
                      ceril => [Mood.quiz, `I'm fine. Where's my armour?`],
                      player => [Mood.confused, `Uh... I didn't get it yet... I DID find the cult's hideout though!`],
                      ceril => [Mood.angry, `Well what are you waiting for? I'm not paying you to blooming sight see you know!`],
                  ];
        case Stage.gaveOrFound:
            return forHazeel
                ? [
                      player => [Mood.quiz, `Hello Ceril. How's things?`],
                      ceril => [Mood.confused, `SIR Ceril! SIR! And I'm not sure but I think the thieves have been back in my house.`],
                      player => [Mood.quiz, `What makes you say that?`],
                      ceril => [Mood.confused, `Well, either I'm going crazy, or theres been an intruder in Jones' room upstairs!`],
                      player => [Mood.neutral, `Oh, heh, ok then.`],
                  ]
                : [
                      player => [Mood.angry, `You owe me money.`],
                      ceril => [Mood.angry, `I owe you nothing you scoundrel! Now get out or I'll have Jones throw you out!`],
                  ];
        case COMPLETE:
            return [
                player => [Mood.neutral, `Hello Ceril.`],
                ...(forHazeel
                    ? [
                          ceril => [
                              Mood.sad,
                              `Oooooh... I may be wrong... but ever since I asked for your help things around here have gone from bad to worse...`,
                          ],
                          ceril => [
                              Mood.angry,
                              `I think you'd better keep out of my way. And for the LAST time: it's SIR Ceril. SIR! It's not that hard to blooming remember!`,
                          ],
                      ]
                    : [
                          ceril => [
                              Mood.neutral,
                              `Well hello again adventurer! It's good to see you again! If it wasn't for your quick thinking the treacherous Jones would have poisoned my family and me by now! We are in your debt.`,
                          ],
                          player => [
                              Mood.neutral,
                              `Don't worry about it, a good deed is its own reward. And that 2000 gold didn't hurt either.`,
                          ],
                      ]),
            ];
        default:
            return [
                player => [Mood.neutral, `Hello Ceril.`],
                ceril => [
                    Mood.angry,
                    `That's SIR Ceril to you, you impudent scamp. Show a bit of respect to your betters. And shouldn't you be recovering my armour?`,
                ],
                player => [Mood.neutral, `Yeah yeah, I'm on it, I'm ON it.`],
            ];
    }
};

const offersArmour: DialogueTree = [
    player => [Mood.happy, `Look! I've recovered your armour!`],
    ceril => [Mood.happy, `Well done! I must say I am very impressed! Come on, hand it over.`],
    ceril => [
        Mood.happy,
        `Before we send you on your way with your payment, I'll just get Jones to whip you up a batch of his special broth.`,
    ],
    player => [
        Mood.confused,
        `I'd rather not if it's all the same to you. I overheard the cultists talking, and apparently Jones is in league with them.`,
    ],
];
const upstairs: DialogueTree = [
    player => [Mood.neutral, `Ceril. How are you?`],
    ...offersArmour,
    ceril => [
        Mood.angry,
        `W-what? RIGHT! You! Come with me upstairs! We're going to blooming well sort this out right now once and for all!`,
    ],
];

const FIVE_COINS = 5;
/**
 * The scroll of an end that is none yet, with a dirge: Lost City's, from a picture of early 2005; "Congratulations! You have - kind of - completed the
 * Hazeel Cult!" in RuneScape's transcript, and in Old School "Oh Dear!" plays to it.
 */
const showsMockScroll = (player: Player): void => {
    const { questReward } = widgets;
    ['5', 'coins.', '', '', '', ''].forEach((text, line) => player.modifyWidget(questReward, { childId: 8 + line, text }));
    player.modifyWidget(questReward, { childId: 2, text: `You have... kind of... completed the Hazeel Cult Quest!` });
    player.outgoingPackets.setItemOnWidget(questReward, 3, gameId(COINS), 250);
    player.interfaceState.openWidget(questReward, { slot: 'screen', multi: false });
    player.music.jingle('rs:death');
};

/** From the armour on there is no way back: it is taken, and paid for, however the talk ends. */
const accusesJones = async (player: Player, ceril: Npc): Promise<void> => {
    const isPaid = evenIfTheyLeave(player, () => {
        giveOrDrop(player, { itemId: gameId(COINS), amount: FIVE_COINS });
        goesFrom(player, Stage.didTask, Stage.gaveOrFound);
    });
    const jones = nearby(player, JONES);
    if (jones) {
        await dialogue(
            [player, { npc: ceril, key: 'ceril' }, { npc: jones, key: 'jones' }],
            [
                ceril => [
                    Mood.angry,
                    `Jones! This commoner says you had something to do with the theft of my armour. What do you have to say for yourself about that?`,
                ],
                jones => [Mood.neutral, `It wasn't me m'lud. I am, as you know, a loyal servant.`],
                ceril => [
                    Mood.angry,
                    `Humph. Quite right too. I cannot fathom why this scoundrel would accuse you of such a crime without evidence to back up his accusations.`,
                ],
                ceril => [
                    Mood.neutral,
                    `Right. I have decided. I have given my word as a nobleman to reward you for your efforts in retrieving my armour.`,
                ],
                ceril => [Mood.neutral, `but I must also compensate Jones for this terrible slander you have made against him.`],
                text => `Sir Ceril gives you 5 gold. Sir Ceril gives Jones 1995 gold.`,
                ceril => [Mood.angry, `Now take it and leave you scoundrel! And don't darken my doorstep again!`],
                jones => [Mood.happy, `Don't worry m'lud, this fool won't be bothering us any more.`],
                text => `Jones smirks at you. You are going to need more than words to prove Jones' treachery.`,
            ],
        ).catch(() => false);
    }
    isPaid();
    if (player.inWorld) {
        showsMockScroll(player);
    }
};

export const talkToCeril = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'ceril' }], tree);
    if (stageOf(player) !== Stage.didTask || isForHazeel(player) || !has(player)) {
        await talks(says(player));
        return;
    }
    if (player.position.level === 0) {
        await talks(upstairs);
        return;
    }
    const isToldAll = await talks([
        ...offersArmour,
        ceril => [Mood.angry, `W-what? RIGHT! You! We're going to blooming well sort this out right now once and for all!`],
    ]);
    if (isToldAll && stageOf(player) === Stage.didTask && givesArmour(player)) {
        await accusesJones(player, npc);
    }
};

/**
 * What was in the cupboard is held under his nose, and Jones is led away: Ceril's end. UNVERIFIED (CQ-118): ours, that it is reached with that,
 * though the thanks after it are not heard out; in Lost City whoever leaves then has nothing.
 */
export const provesIt = async (player: Player): Promise<void> => {
    const found = await dialogue(
        [player],
        [
            text =>
                `You search the cupboard thoroughly. You find a bottle of poison and a mysterious amulet. You pass your discovery on to Ceril.`,
            player => [Mood.angry, `Ceril!`],
        ],
    );
    const [ceril, jones] = [nearby(player, CERIL), nearby(player, JONES)];
    if (!found || !ceril || !jones) {
        return;
    }
    let isLedAway = false;
    const isOver = evenIfTheyLeave(player, () => {
        if (isLedAway) {
            goesFrom(player, Stage.gaveOrFound, 'complete');
        }
    });
    await dialogue(
        [player, { npc: ceril, key: 'ceril' }, { npc: jones, key: 'jones' }, { npc: GUARD, key: 'guard' }],
        [
            ceril => [Mood.angry, `What do you want now you scoundrel?`],
            player => [Mood.angry, `Look what I've found in the cupboard!`],
            text => `You hand Ceril the bottle of poison.`,
            ceril => [Mood.shock, `I... I don't believe it! Poison! JONES!`],
            jones => [Mood.neutral, `You called m'lud?`],
            ceril => [Mood.angry, `JONES! Just WHAT is this POISON doing here???`],
            jones => [Mood.scared, `P-p-poison??? yeah... uh... well, hmm... Oh, it's for Killing rats.`],
            jones => [Mood.neutral, `Yes, that's right. Killing rats. I am but a loyal butler sir.`],
            ceril => [Mood.angry, `Rats eh? Yes, fair enough. Sorry to have doubted you old boy.`],
            player => [Mood.angry, `Then how about this?`],
            text => `You show Ceril the amulet from the cupboard.`,
            ceril => [
                Mood.shock,
                `Wh-what??? I've seen this amulet before... The thieves that broke in... One of them was wearing an identical amulet! Jones! I don't believe it!`,
            ],
            ceril => [Mood.angry, `Jones! We trusted you! We took you into our home!`],
            jones => [
                Mood.angry,
                `You senile old fool... It was all too easy! I should have killed you and your pathetic family weeks ago!`,
            ],
            ceril => [Mood.sad, `To think we took you in and trusted you... and this is how you repay us...`],
            ceril => [Mood.angry, `GUARD!`],
            text => `A Guard rushes into the house.`,
            ceril => [Mood.angry, `Take him away. Attempted murder and burglary.`],
            jones => [
                Mood.angry,
                `Don't think this is the last you have heard of me Ceril. You and your family will pay dearly for this. GLORY TO HAZEEL! ALL PRAISE ZAMORAK!`,
            ],
            guard => [Mood.neutral, `Now now. Come along quietly. There'll be no revenge where YOU'RE going - Port Sarim Jail.`],
            execute(() => {
                isLedAway = true;
                if (jones.exists) {
                    // For everybody, until another comes
                    jones.kill();
                }
            }),
            ceril => [Mood.sad, `It looks like I am indebted to you sirrah!`],
            player => [Mood.neutral, `No problem. We all make mistakes.`],
            ceril => [
                Mood.sad,
                `But if it weren't for you... My whole family... we could have been... I apologise for my harshness before.`,
            ],
            ceril => [
                Mood.neutral,
                `the very least I can do is to reward you for your noble efforts, and to offer my sincerest apologies as a Lord and gentleman.`,
            ],
            player => [Mood.happy, `Thank you Lord Ceril.`],
            ceril => [Mood.happy, `No, no, thank YOU! Feel free to stop by anytime adventurer!`],
        ],
    ).catch(() => false);
    isOver();
};
