import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, Stage, isForHazeel, manOrLady, stageOf } from './stages';

/**
 * The guard, the boy and the chef: carnillean_guard.rs2, philipe_carnillean.rs2 and claus_the_chef.rs2. The two later games have nearly all their words
 * too, so of August 2007 at the latest; the faces are Lost City's.
 */
const guardSays = (player: Player): DialogueTree => {
    const forHazeel = isForHazeel(player);
    switch (stageOf(player)) {
        case Stage.notStarted:
            return [
                player => [Mood.neutral, `Hello.`],
                guard => [
                    Mood.neutral,
                    `Hello there. I haven't seen you around here before. If you've come to admire the Carnillean family home I must warn you not to cause any trouble.`,
                ],
                guard => [
                    Mood.neutral,
                    `Due to recent criminal activities against such prominent Ardougnians, I have been sent here on special guard duty to ensure the Carnilleans' security.`,
                ],
                guard => [
                    Mood.neutral,
                    `Anyone caught interfering with the person or possessions of any Carnilleans will be taken to jail so quickly that their feet won't even touch the floor!`,
                ],
                player => [Mood.confused, `Well, I wasn't actually planning on doing anything like that...`],
                guard => [Mood.neutral, `Glad to hear it. Let's keep it that way, hmmm?`],
            ];
        case Stage.pouredPoison:
            return [
                player => [Mood.neutral, `Hello there.`],
                guard => [
                    Mood.neutral,
                    `Hello. The sarge is furious with me! Apparently those loony cultists have been back somehow without me noticing! I got a right roasting earlier...`,
                ],
                guard => [
                    Mood.neutral,
                    `I don't exactly know what they got up to in the house... but that's besides the point. Sir Ceril was extremely upset, and I don't blame him.`,
                ],
            ];
        case Stage.gaveOrFound:
            return [
                player => [Mood.neutral, `Hello guard.`],
                ...(forHazeel
                    ? [
                          guard => [
                              Mood.neutral,
                              `Hello adventurer. I hope you find the cult soon we have a horrible suspicion that there's been another burglary.`,
                          ],
                          player => [Mood.neutral, `That's worrying.`],
                          guard => [
                              Mood.neutral,
                              `Yes, it is. What's worse is I have no idea how they keep doing it. It's like they do it under my very nose!`,
                          ],
                      ]
                    : [
                          guard => [
                              Mood.neutral,
                              `Hello adventurer. I hear you accused Jones the butler of being an accomplice of that loony cult. Is that true?`,
                          ],
                          player => [Mood.sad, `That's true, but nobody believes me.`],
                          guard => [
                              Mood.neutral,
                              `You have my utter faith adventurer. I can't openly defy my employer, Sir Ceril, but I'd like you to know that I think you're on the right track there.`,
                          ],
                          player => [Mood.happy, `Hey, thanks! That actually does make me feel a bit better!`],
                          guard => [
                              Mood.neutral,
                              `You've already proven to me that you're a law-abiding citizen. Besides, I always found it suspicious that Jones would just show up here on the doorstep the very day after the old butler died in such suspicious`,
                          ],
                          guard => [Mood.neutral, `circumstances. Good luck in clearing your name. You have my support.`],
                      ]),
            ];
        case COMPLETE:
            return [
                player => [Mood.neutral, `Hello.`],
                forHazeel
                    ? guard => [
                          Mood.angry,
                          `You again? Didn't I make it clear you're not welcome around here? Clear off before you make me get rough with you!`,
                      ]
                    : guard => [
                          Mood.neutral,
                          `Hello again adventurer. Still hanging around here eh? I'll be honest, I'm glad someone of your ability is around to assist me in case of trouble.`,
                      ],
            ];
        case Stage.didTask:
            if (forHazeel) {
                return [
                    player => [Mood.neutral, `Hello.`],
                    guard => [
                        Mood.neutral,
                        `Hello again adventurer. Still hanging around here eh? Let me know if you spot any of those loony cultists sniffing around.`,
                    ],
                ];
            }
    }
    return [
        player => [Mood.neutral, `Hello.`],
        guard => [
            Mood.neutral,
            `Hello. I hear tell you're after that loony cult who broke in the other night. It always gladdens me when civilians assist the law like this.`,
        ],
    ];
};

const toys: DialogueTree = [
    player => [Mood.neutral, `Hello there.`],
    philipe => [Mood.quiz, `What have you brought me? I want some more toys!`],
    player => [Mood.neutral, `I'm afraid I don't have any toys.`],
    philipe => [Mood.angry, `TOYS! I WANT TOYS!`],
];
const breakIn: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    philipe => [Mood.quiz, `Mommy said you're here to kill all the nasty people that keep breaking in.`],
    player => [Mood.confused, `Something like that.`],
    philipe => [Mood.quiz, `Can I watch?`],
    player => [Mood.shock, `No!`],
];
const HELLO: DialogueTree[number] = player => [Mood.neutral, `Hello youngster.`];
const missesJones = (player: Player): DialogueTree => [
    HELLO,
    philipe => [Mood.angry, `Daddy says you don't like Mr Jones. Mr Jones is nice. He brings me toys and sweets.`],
    player => [Mood.neutral, `Jones is a bad man, Philipe.`],
    philipe => [Mood.angry, `You're a bad ${manOrLady(player)}! I don't like you!`],
    player => [Mood.neutral, `I'll try and console myself about that disappointment somehow.`],
];

const philipeSays = (player: Player): DialogueTree => {
    const forHazeel = isForHazeel(player);
    switch (stageOf(player)) {
        case Stage.notStarted:
            return toys;
        case Stage.pouredPoison:
            return [
                player => [Mood.neutral, `Hello youngster.`],
                text => `The boy looks very upset.`,
                philipe => [Mood.sad, `Someone killed scruffy. I liked scruffy. He never told me off.`],
                player => [Mood.neutral, `Yeah. It's a real shame.`],
                philipe => [Mood.sad, `I want my mommy.`],
            ];
        case Stage.didTask:
            return forHazeel ? breakIn : [HELLO, ...breakIn];
        case Stage.gaveOrFound:
            return forHazeel
                ? [
                      HELLO,
                      philipe => [Mood.quiz, `Why are you still here?`],
                      player => [Mood.neutral, `Just looking around.`],
                      philipe => [Mood.quiz, `Have you got me some toys?`],
                      player => [Mood.neutral, `Nope.`],
                      philipe => [Mood.angry, `Then I don't like you!`],
                      player => [Mood.neutral, `Gee. I guess I'll just have to live with that then.`],
                  ]
                : missesJones(player);
        case COMPLETE:
            return forHazeel ? toys : missesJones(player);
        default:
            return breakIn;
    }
};

const howAreYou: DialogueTree = [
    player => [Mood.neutral, `Hello there.`],
    claus => [Mood.neutral, `Hello! How are you today??`],
    player => [Mood.neutral, `Not bad, thanks.`],
    claus => [Mood.neutral, `Good good.`],
];
const clausSays = (player: Player): DialogueTree => {
    const forHazeel = isForHazeel(player);
    switch (stageOf(player)) {
        case COMPLETE:
            return [
                player => [Mood.neutral, `Hiya.`],
                ...(forHazeel
                    ? [
                          claus => [Mood.angry, `Get out of my kitchen scoundrel. You're NOT welcome HERE.`],
                          player => [Mood.neutral, `Ok ok, keep your hair on.`],
                          claus => [Mood.angry, `Is THAT supposed to be FUNNY? OUT! Before I call the Guard!`],
                      ]
                    : [
                          claus => [Mood.happy, `Well hello there adventurer! Are we fit and well?`],
                          player => [Mood.neutral, `Yep, fine thanks.`],
                          claus => [Mood.happy, `Glad to hear it.`],
                      ]),
            ];
        case Stage.didTask:
            return forHazeel
                ? [
                      player => [Mood.neutral, `Hello Claus.`],
                      claus => [
                          Mood.confused,
                          `I... just CAN'T understand it! How? HOW could someone poison my delicious food without me even noticing??? I... I just don't understand!`,
                      ],
                      claus => [
                          Mood.sad,
                          `Oh man... I hope I don't lose my job over this... but HOW? How did they do it? And why would the villain want to kill poor Scruffy anyway? He was such a good dog...`,
                      ],
                      text => `Claus wipes away a tear.`,
                      player => [Mood.neutral, `Yeah. It's a real mystery, huh?`],
                  ]
                : howAreYou;
        case Stage.gaveOrFound:
            return forHazeel
                ? [
                      player => [Mood.neutral, `Hello there.`],
                      claus => [Mood.sad, `Those animals... how could they do that to poor Scruffy? What kind of lowlife would do that???`],
                      player => [Mood.neutral, `Get over it, it was only a dog.`],
                  ]
                : howAreYou;
        case Stage.pouredPoison:
            return [
                claus => [Mood.neutral, `Hello there. Caught any of those weird thieves yet?`],
                player => [Mood.neutral, `Nope. Afraid not.`],
                claus => [Mood.neutral, `Well, keep at it!`],
            ];
        case Stage.tookSide:
            return [
                player => [Mood.neutral, `Hiya.`],
                claus => [
                    Mood.quiz,
                    `You're that adventurer the family asked to help get those weird cultists who keep breaking in, right?`,
                ],
                player => [Mood.neutral, `That's me.`],
                claus => [Mood.neutral, `Good luck with that!`],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello there.`],
                claus => [Mood.neutral, `Sorry! Can't stop to chat! You would be AMAZED at how many meals this family gets through daily!`],
            ];
    }
};

/**
 * Lost City has none of hers. While the quest is on, Old School's words from before it rewrote the quest, of which RuneScape has those for Hazeel's
 * side too; before and after it, 2009scape's, which RuneScape has as well. The faces are ours.
 */
const henryetaSays = (player: Player): DialogueTree => {
    const HELLO_LADY: DialogueTree[number] = player => [Mood.neutral, `Hello.`];
    const forHazeel = isForHazeel(player);
    const tooDepressed: DialogueTree = [
        HELLO_LADY,
        henryeta => [Mood.sad, `I'm sorry. I am far too depressed to talk to anybody right now. Oh... poor Scruffy...`],
        player => [Mood.sad, `Yeah. Poor Scruffy.`],
    ];
    switch (stageOf(player)) {
        case Stage.tookSide:
            return [
                player => [Mood.neutral, `Hello madam.`],
                henryeta => [
                    Mood.sad,
                    `I hope you found those awful hooligan cultists! I simply cannot sleep at night knowing they're loose!`,
                ],
                ...((forHazeel
                    ? [
                          player => [Mood.neutral, `I'm afraid not.`],
                          henryeta => [Mood.angry, `Humph. You really are useless aren't you?`],
                          player => [Mood.neutral, `Yup. Guess I am.`],
                      ]
                    : [
                          player => [Mood.neutral, `I know, I know, I'm working on it ok?`],
                          henryeta => [Mood.sad, `I don't know, honestly I don't. There are some very odd folk around these parts.`],
                      ]) as DialogueTree),
            ];
        case Stage.didTask:
            return forHazeel
                ? tooDepressed
                : [
                      HELLO_LADY,
                      henryeta => [
                          Mood.neutral,
                          `Oh, hello again adventurer. I trust you did not have too much trouble dealing with those hooligans?`,
                      ],
                      player => [Mood.happy, `Nah, it was a piece of cake.`],
                  ];
        case Stage.gaveOrFound:
            return forHazeel
                ? tooDepressed
                : [
                      player => [Mood.neutral, `Hello Henryeta.`],
                      henryeta => [
                          Mood.angry,
                          `You! Don't think you can go accusing our trusted staff and then waltz up to me as though nothing has happened!`,
                      ],
                      player => [Mood.neutral, `Everything I said was the truth.`],
                      henryeta => [
                          Mood.angry,
                          `HA! Don't be so ridiculous! Next you'll be trying to tell me Jones murdered our old butler!`,
                      ],
                  ];
        case Stage.pouredPoison:
            return [
                player => [Mood.neutral, `Hello. Are you okay?`],
                henryeta => [
                    Mood.sad,
                    `No, no I am very far from OK. Those hooligans slaughtered my precious Scruffy! I shall never recover! I am emotionally scarred for life!`,
                ],
                player => [Mood.neutral, `It WAS only a dog you know...`],
            ];
        case COMPLETE:
            return forHazeel
                ? [
                      HELLO_LADY,
                      henryeta => [
                          Mood.quiz,
                          `Oh, it's you. I'm very disappointed that you never found those awful cultists. You're quite useless really, aren't you?`,
                      ],
                      player => [Mood.happy, `Yup, I guess I am.`],
                  ]
                : [
                      HELLO_LADY,
                      henryeta => [
                          Mood.neutral,
                          `Hello again adventurer! Since you dealt with those horrible hooligan cultists, things have vastly improved for us around here!`,
                      ],
                      player => [Mood.happy, `My pleasure, Lady Henryeta.`],
                  ];
        default:
            return [
                henryeta => [
                    Mood.neutral,
                    `Oh, hello. I'm afraid I'm not very presentable at the moment. I've been under incredible stress of late! It's ruining my complexion!`,
                ],
                player => [Mood.neutral, `Why? What's wrong?`],
                henryeta => [Mood.neutral, `It's those awful cultists! I just don't feel safe here anymore!`],
            ];
    }
};

const talksAs =
    (key: string, says: (player: Player) => DialogueTree) =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        await dialogue([player, { npc, key }], says(player));
    };
export const talkToGuard = talksAs('guard', guardSays);
export const talkToPhilipe = talksAs('philipe', philipeSays);
export const talkToClaus = talksAs('claus', clausSays);
export const talkToHenryeta = talksAs('henryeta', henryetaSays);
