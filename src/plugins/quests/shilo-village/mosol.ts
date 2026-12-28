import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { QUEST_ID as JUNGLE_POTION } from '@plugins/quests/jungle-potion/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Item, Stage, gives, hasOne, isDone, stageOf } from './stages';
import { undeadCome } from './undead';

/**
 * Mosol Rei, who keeps the undead from getting out of Shilo Village: mosol_rei.rs2, held against both games' transcripts. Asked what danger there
 * is, he is answered by the undead themselves.
 */
const UNDEAD_STAY = standsFor(200);
/** Inside the wooden gate. */
const IN_THE_VILLAGE = new Position(2866, 2952, 0);

/** Whether he takes them for the one he sent: with the belt, or once Trufitus has it. */
const wasSent = (player: Player): boolean => hasOne(player, Item.belt) || stageOf(player) > Stage.notStarted;
/** Whether he gives no other. One who has only just brought it to Trufitus gets a second, which Trufitus has a word for (Lost City, both). */
const hasBelt = (player: Player): boolean => hasOne(player, Item.belt) || stageOf(player) > Stage.started;

const THANKS = `Ok. Thanks for your help.`;
const DANGER = `What danger is there around here?`;
const WHY_UNDEAD = `Why are the undead here?`;
const WHAT_CAN_WE = `What can we do?`;
const SHAMAN = `I'll go to see the Shaman.`;
const SORRY = `Oh, ok, sorry for bothering you.`;
const WHO_KNOWS = `Maybe you know someone who does know something?`;

const mosolTalks = (player: Player, mosol: Npc): DialogueTree => {
    const thanks: DialogueTree = [player => [Mood.neutral, THANKS], npc => [Mood.neutral, `You're welcome Bwana, good luck.`]];
    const sorry: DialogueTree = [
        player => [Mood.neutral, `Oh, Ok, sorry for bothering you.`],
        npc => [Mood.neutral, `Ok, perhaps you'd like to be on your way now?`],
    ];
    const danger: DialogueTree = [
        player => [Mood.happy, DANGER],
        npc => [Mood.neutral, `Can you not see Bwana? This whole area is infested with the living dead.`],
        execute(() => {
            mosol.say('Arrggghhh, here are some now!');
            player.sendMessage('Mosol Rei: Arrggghhh, here are some now!');
            void undeadCome(player, UNDEAD_STAY);
        }),
    ];
    const shaman: DialogueTree = [
        player => [Mood.neutral, SHAMAN],
        npc => [
            Mood.neutral,
            hasBelt(player)
                ? `Well, if you go to see the Shaman, please give him that Wampum belt I gave to you, it will give him more details about our situation down here.`
                : `Well, that would be helpful Bwana. If you're sure you want to go, you can take a Wampum belt to him for me. It will give the Shaman, Trufitus the story of our problems down here. Are you sure you want to go?`,
        ],
        options => [
            `Errr, I'm having second thoughts now.`,
            [
                player => [Mood.neutral, `Errr, I'm having second thoughts now.`],
                npc => [Mood.neutral, `That's Ok Bwana, it's a big responsibility. Come back and see me if you change your mind.`],
            ],
            `Yes, I'm sure and I'll take the Wampum belt to Trufitus.`,
            [leadTo(() => belt)],
            THANKS,
            thanks,
        ],
    ];
    const belt: DialogueTree = [
        player => [Mood.neutral, `Yes, I'm sure and I'll take the Wampum belt to Trufitus.`],
        ...(hasBelt(player)
            ? [
                  npc => [
                      Mood.neutral,
                      `That's great Bwana, if you give Trufitus the Wampum belt I gave you, it will give him more details of our current situation.`,
                  ],
              ]
            : [
                  npc => [Mood.neutral, `I would be very grateful if you did. Here take this...`],
                  execute(() => gives(player, Item.belt)),
                  item => [Item.belt, `Mosol gives you a Wampum belt.`],
                  npc => [
                      Mood.neutral,
                      `Please can you give it to Trufitus. He may be able to give you extra details on the legend surrounding Rashiliyia. Good luck!`,
                  ],
              ]),
    ];
    const whoKnows: DialogueTree = [
        player => [Mood.neutral, WHO_KNOWS],
        npc => [
            Mood.neutral,
            `My guess is that this has something to do with the legend of Rashiliyia. But you need to speak to the Shaman in 'Tai Bwo Wannai' village to get more details about that.`,
        ],
        npc => [Mood.neutral, `I really have to fight these undead now Bwana, before they take over the world!`],
        options => [SORRY, sorry, SHAMAN, [leadTo(() => shaman)], THANKS, thanks],
    ];
    const legend: DialogueTree = [
        player => [Mood.neutral, `Legend you say?`],
        npc => [Mood.angry, `Yes.... I said it is a legend that I know nothing about.`],
        options => [
            SORRY,
            sorry,
            `Oh come on, you must know something.`,
            [
                player => [Mood.neutral, `Oh come on, you must know something?`],
                text => `Mosol lowers his head in deep concentration.`,
                npc => [Mood.neutral, `Well, let me think now...`],
                text => `He scratches his head...`,
                npc => [Mood.neutral, `Hmmm, there was something I think that might help...`],
                text => `Mosol strains to remember something...`,
                npc => [Mood.neutral, `Nope, sorry. It's gone.`],
                options => [WHO_KNOWS, [leadTo(() => whoKnows)], `Oh, Ok, sorry for bothering you.`, sorry, THANKS, thanks],
            ],
            WHO_KNOWS,
            [leadTo(() => whoKnows)],
            THANKS,
            thanks,
        ],
    ];
    const whyUndead: DialogueTree = [
        player => [Mood.neutral, WHY_UNDEAD],
        npc => [
            Mood.neutral,
            `Rashiliyia! The Queen of the undead has risen! She is the mother of the undead creatures that roam this land. But alas I know nothing of the legend that surrounds her.`,
        ],
        options => [
            `Legend you say?`,
            [leadTo(() => legend)],
            `I don't think this is something I can help with at the moment.`,
            [
                player => [Mood.neutral, `Sorry, but I don't think this is something that I can help with at the moment!`],
                npc => [Mood.neutral, `Ok, I understand Bwana! You may as well be on your way then.`],
            ],
            THANKS,
            thanks,
        ],
    ];
    const canHelp: DialogueTree = [
        player => [Mood.happy, `Can I help in any way?`],
        npc => [
            Mood.neutral,
            `I don't think so Bwana, but you may want to consult with Trufitus the Shaman in Tai Bwo Wannai village, he may have some information which could help.`,
        ],
        options => [
            WHY_UNDEAD,
            [leadTo(() => whyUndead)],
            WHAT_CAN_WE,
            [leadTo(() => whatCanWe)],
            SHAMAN,
            [leadTo(() => shaman)],
            THANKS,
            thanks,
        ],
    ];
    const whatCanWe: DialogueTree = [
        player => [Mood.happy, WHAT_CAN_WE],
        npc => [
            Mood.neutral,
            `We're doing all we can to keep the undead at bay. The village is covered in a deadly green mist. If you go into the village, a terrible sickness will befall you.`,
        ],
        npc => [
            Mood.neutral,
            `And the undead are even stronger beyond the gates. My guess is that it has something to do with the Legend of Rashiliyia.`,
        ],
        npc => [
            Mood.neutral,
            `But you would need to talk to the Shaman in Tai Bwo Wannai village to get more details about that. I really have to go now and fight these undead.`,
        ],
        options => [
            WHY_UNDEAD,
            [leadTo(() => whyUndead)],
            WHAT_CAN_WE,
            [leadTo(() => whatCanWe)],
            `Can I help in any way?`,
            [leadTo(() => canHelp)],
            SHAMAN,
            [leadTo(() => shaman)],
            THANKS,
            thanks,
        ],
    ];
    if (wasSent(player)) {
        return [
            npc => [Mood.neutral, `Hey there Bwana, have you delivered that Wampum Belt to Trufitus yet?`],
            options => [
                `Yes, of course!`,
                [
                    player => [Mood.neutral, `Yes, of course!`],
                    npc => [
                        Mood.neutral,
                        `Well hopefully Trufitus will come up with some good ideas on how to resolve this problem with Rashiliyia. You should talk to him if you really want to help.`,
                    ],
                ],
                `Not yet, I've been busy.`,
                [
                    player => [Mood.neutral, `Not yet, I've been busy.`],
                    npc => [
                        Mood.neutral,
                        `If you can take it to him quickly, it would help me out a lot. If not, please can you give it back to me so that I can send a scout to deliver it.`,
                    ],
                ],
            ],
            options => [THANKS, thanks, WHY_UNDEAD, [leadTo(() => whyUndead)]],
        ];
    }
    return [
        text => `Mosol seems to be looking around very cautiously. He jumps a little when you approach and talk to him.`,
        npc => [Mood.neutral, `Run! Run for your life! Save yourself! I'll keep them back as long as I can...`],
        options => [
            `Why do I need to run?`,
            [
                player => [Mood.happy, `Why do I need to run?`],
                npc => [Mood.neutral, `Your very life is in danger. Rashiliyia has returned and we are all doomed.`],
                options => [
                    `Rashiliyia? Who is she?`,
                    [
                        player => [Mood.happy, `Rashiliyia? Who is she?`],
                        npc => [
                            Mood.neutral,
                            `Rashiliyia is the Queen of the dead. She has returned and has brought a plague of undead with her. They now occupy our village and we have them trapped. I warn people like yourself to stay away.`,
                        ],
                        options => [
                            WHAT_CAN_WE,
                            [leadTo(() => whatCanWe)],
                            `Uh, it sounds nasty, just the kind of thing I want to avoid.`,
                            [
                                player => [Mood.happy, `Uh, it sounds nasty, just the kind of thing I want to avoid!`],
                                npc => [
                                    Mood.sad,
                                    `Quite right, Bwana, please make all haste! Before your spine turns to water as we speak.`,
                                ],
                            ],
                            THANKS,
                            thanks,
                        ],
                    ],
                    DANGER,
                    [leadTo(() => danger)],
                    THANKS,
                    thanks,
                ],
            ],
            `Yeah... Ok, I'm running!`,
            [player => [Mood.happy, `Yeah... Ok, I'm running!`], npc => [Mood.neutral, `God speed to you my friend.`]],
            `Who are you?`,
            [
                player => [Mood.happy, `Who are you?`],
                npc => [
                    Mood.neutral,
                    `I am Mosol Rei, I am a Jungle Warrior. I used to live in this village, but it is too dangerous for you to stay around here.`,
                ],
                options => [
                    `Mosol Rei, that's a nice name.`,
                    [
                        player => [Mood.happy, `Mosol Rei, that's a nice name.`],
                        text => `Mosol looks at you and shakes his head in bewilderment.`,
                        npc => [Mood.quiz, `Thanks, but you really should leave.`],
                    ],
                    DANGER,
                    [leadTo(() => danger)],
                    THANKS,
                    thanks,
                ],
            ],
            THANKS,
            thanks,
        ],
    ];
};

const NOT_YET: DialogueTree = [
    npc => [
        Mood.neutral,
        `Sorry Bwana, I cannot help you at this time. Go and talk to Trufitus at Tai Bwo Wannai, I believe he needs some help.`,
    ],
];

const LEADS_IN = `Yes, Ok, I'll go into the village!`;
const isSafe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Greetings!`],
    npc => [
        Mood.happy,
        `Greetings Bwana! We've removed the threat of Rashiliyia and though there are still some random outbreaks of undead activity we are more than able to deal with it.`,
    ],
    npc => [Mood.happy, `You're welcome to enter the village now Bwana,\nshall I show you the way?`],
    options =>
        titled('You can now enter Shilo Village.', [
            LEADS_IN,
            [
                text => `Mosol leads you into the village.`,
                execute(() => {
                    player.jumpTo(IN_THE_VILLAGE.copy());
                    player.sendMessage('Mosol leaves you by the gate and walks back out into the jungle.');
                }),
            ],
            `I think I'll see it some other time.`,
            [execute(() => player.sendMessage('You decide not to visit the village.'))],
        ]),
];

export const talkToMosol: npcInteractionActionHandler = async ({ player, npc }) => {
    const knowsHerbs = questStageReached(questProgressOf(player, JUNGLE_POTION), 'complete');
    await dialogue([player, { npc, key: 'npc' }], !knowsHerbs ? NOT_YET : isDone(player) ? isSafe(player) : mosolTalks(player, npc));
};
