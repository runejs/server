import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { fremennikName, isFremennik, isUnderWay, owns, stateOf, takesOn, trialOf, update, wins } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Sigli the Huntsman: viking_sigil.rs2. Of the two talismans, alike to the eye, 3697 is the empty one and 3696 holds the Draugen. */
export const SIGLI = 'rs:sigli_the_huntsman';
export const TALISMAN = 'rs:hunters_talisman:3697';
export const FULL_TALISMAN = 'rs:hunters_talisman';

const takesTalisman = (player: Player): DialogueTree =>
    player.inventory.isFull()
        ? [
              sigli => [
                  Mood.neutral,
                  `To defeat the Draugen you will need a special item; I have one to give you but it seems as though your inventory is too full to accept it.`,
              ],
          ]
        : [
              execute(() => {
                  takesOn(player, 'sigli');
                  player.giveItem(TALISMAN);
              }),
              sigli => [
                  Mood.neutral,
                  `We do this with a special talisman. Here, take it; it will let you track the Draugen while it's invisible, and when you defeat it will absorb its essence.`,
              ],
              sigli => [
                  Mood.neutral,
                  `I want you to track the Draugen, defeat it, and store its essence in that talisman for me. If you can do this important task for my clan, I will vote for you.`,
              ],
              sigli => [Mood.neutral, `Take care of the talisman, and see me when you have completed this task.`],
          ];

const takesPart = (player: Player): DialogueTree => [
    sigli => [Mood.quiz, `What do you want outerlander?`],
    player => [Mood.quiz, `Are you a member of the council?`],
    sigli => [
        Mood.neutral,
        `The Fremennik council of elders? I am pleased to say that I am. My value as a huntsman is recognised by my position there.`,
    ],
    player => [Mood.quiz, `I was wondering if I could persuade you to vouch for me as a member of your clan?`],
    sigli => [
        Mood.neutral,
        `You? ... well... I am not totally against the idea outerlander. If you can demonstrate some hunting skills then perhaps I may offer my vote.`,
    ],
    player => [Mood.quiz, `How can I prove my hunting skills to you? I can go kill, like, a hundred chickens for you right now!`],
    sigli => [Mood.shock, `Chickens? You think that would impress me?`],
    player => [Mood.quiz, `Cows then? I can kill cows until, er, the cows come home.`],
    sigli => [
        Mood.neutral,
        `No. The prey I have in mind for you to prove your worth to me is something far more dangerous. Far more difficult. Far more deadly.`,
    ],
    player => [Mood.quiz, `Not... Giant Rats?!?!`],
    sigli => [
        Mood.neutral,
        `I suspect you are mocking me outerlander. You will need to prove your skill as a hunter to me by tracking and defeating... The Draugen.`,
    ],
    options => [
        `What's a Draugen?`,
        [
            player => [Mood.quiz, `What's a Draugen? Some kind of cheap barbarian rip-off of a dragon?`],
            sigli => [Mood.neutral, `Hmmm. No, the words are slightly similar I suppose, but they are very different creatures.`],
            sigli => [
                Mood.neutral,
                `The Draugen is an evil ghost from Fremennik mythology, that devours the souls of those brave warriors who meet their ends at sea.`,
            ],
            sigli => [
                Mood.neutral,
                `It stalks the coastlines, invisible to all. It brings us bad fortunes, and curses our journeys across the seas. It is also unkillable by normal means.`,
            ],
            player => [
                Mood.confused,
                `...Let me get this straight; You want me to hunt an unkillable, invincible, and invisible enemy? How am I supposed to do that?`,
            ],
            sigli => [
                Mood.neutral,
                `Well outerlander, should you accept my challenge I will show you a special hunter's trick that will help you. Do you accept the challenge?`,
            ],
            options => [
                `Yes`,
                [
                    player => [
                        Mood.neutral,
                        `Well, I need every vote I can get in the council of elders, but this certainly sounds impossible to do...`,
                    ],
                    sigli => [
                        Mood.neutral,
                        `Not at all outerlander. The Draugen is indeed impossible to kill, but that is not the same as being impossible to fight against.`,
                    ],
                    sigli => [
                        Mood.neutral,
                        `Every time he takes a Fremennik life, he gains in power, so to keep it from becoming too powerful we hunters hunt it and steal its life force.`,
                    ],
                    leadTo(takesTalisman),
                ],
                `No`,
                [
                    player => [
                        Mood.angry,
                        `Forget it! This all sounds like way too much work for a stupid vote at a meeting! I'll find someone else instead.`,
                    ],
                ],
            ],
        ],
        `Forget it.`,
        [
            player => [
                Mood.angry,
                `Forget it! This all sounds like way too much work for a stupid vote at a meeting! I'll find someone else instead.`,
            ],
        ],
    ],
];

const anotherTalisman = (player: Player): DialogueTree =>
    player.inventory.isFull()
        ? [text => `Your inventory is too full to accept another Talisman.`]
        : [execute(() => player.giveItem(TALISMAN))];

const ofTheHunt = (player: Player): DialogueTree => {
    if (!stateOf(player).hasBeatenDraugen) {
        return owns(player, TALISMAN)
            ? [
                  sigli => [Mood.quiz, `Hello again outerlander. Have you managed to hunt down the terrible Draugen yet?`],
                  player => [Mood.sad, `Not yet...`],
                  sigli => [
                      Mood.neutral,
                      `Hmmm. Laziness is not a trait that I admire. I suggest you go and do so if you wish me to vouchsafe for you to our council of elders.`,
                  ],
              ]
            : [
                  sigli => [Mood.quiz, `Hello again outerlander. Have you managed to hunt down the terrible Draugen yet?`],
                  player => [Mood.sad, `Not yet... I lost the talisman you gave me.`],
                  sigli => [
                      Mood.neutral,
                      `The typical careless regard for valuable objects I would expect from an outerlander such as yourself. Do not lose THIS one.`,
                  ],
                  leadTo(anotherTalisman),
              ];
    }
    if (player.inventory.has(FULL_TALISMAN)) {
        return [
            sigli => [
                Mood.neutral,
                `I saw the entire hunt. Let me take that talisman from you; I would be honoured to speak out for you to our council of elders after such a hunt, outerlander.`,
            ],
            player => [Mood.happy, `Thanks!`],
            execute(() => {
                for (const key of [TALISMAN, FULL_TALISMAN]) {
                    takeItems(player, gameId(key), player.inventory.size);
                }
                wins(player, 'sigli');
            }),
        ];
    }
    if (player.bank.has(FULL_TALISMAN)) {
        return [
            player => [Mood.happy, `I have defeated the Draugen!`],
            sigli => [
                Mood.neutral,
                `And where is your proof of the hunt, outerlander? Without proof of the hunt it as though it never happened.`,
            ],
            player => [Mood.neutral, `I have the talisman in my bank!`],
            sigli => [Mood.neutral, `Then bring it to me. I require the proof of the hunt.`],
        ];
    }
    return [
        player => [Mood.sad, `I defeated the draugen, but I have lost the talisman to prove I did.`],
        sigli => [
            Mood.neutral,
            `An amateurish mistake, outerlander. Any hunt without the proof of it is naught but empty boasting. Take this and try once more.`,
        ],
        execute(() => !player.inventory.isFull() && update(player, { hasBeatenDraugen: false })),
        leadTo(anotherTalisman),
    ];
};

const ofSigli = (player: Player): DialogueTree => {
    if (isFremennik(player)) {
        return [
            player => [Mood.happy, `Hello again Sigli.`],
            sigli => [Mood.quiz, `Hello again to you ${fremennikName(player)}. How goes the hunt?`],
            player => [Mood.confused, `The hunt? I've already done your task! That's why I'm a Fremennik now!`],
            sigli => [
                Mood.neutral,
                `You think so do you? The Draugen is always out there, just as I and my hunters are always on its trail to keep it at bay.`,
            ],
            sigli => [Mood.sad, `The hunt will never end until I do.`],
        ];
    }
    if (!isUnderWay(player)) {
        return [
            sigli => [
                Mood.neutral,
                `I do not speak to outerlanders. If you have anything of import to say, go and speak to the Chieftain.`,
            ],
        ];
    }
    const state = trialOf(player, 'sigli');
    return orOfTheFlower(
        player,
        SIGLI,
        state === 'won'
            ? [
                  player => [Mood.quiz, `So can I rely on your vote with the council of elders in my favour?`],
                  sigli => [
                      Mood.happy,
                      `Absolutely outerlander! Anyone brave enough to hunt and defeat the Draugen will be a great addition to our clan!`,
                  ],
              ]
            : [leadTo(state ? ofTheHunt : takesPart)],
    );
};

export const talkToSigli: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, ...bothAs(npc, 'sigli')], ofSigli(player));
};
