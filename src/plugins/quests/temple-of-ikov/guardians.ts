import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { PickupRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { ARMADYLS_PENDANT, DONE, GUARDIANS, IN_BOX, LUCIENS_PENDANT, STAFF, Stage, goesFrom, isDone, owns, stageOf } from './stages';

/** The Guardians of Armadyl and their staff: guardian_of_armadyl.rs2. */
const givesPendant = (player: Player): void => giveOrDrop(player, { itemId: gameId(ARMADYLS_PENDANT), amount: 1 });

/** Talks, and sets upon the player if it has come to that. */
const talksWith = async (player: Player, npc: Npc, tree: (sets: () => void) => DialogueTree): Promise<void> => {
    let isAngered = false;
    const over = await dialogue(
        [player, { npc, key: 'guardian' }],
        tree(() => (isAngered = true)),
    );
    if (over && isAngered) {
        turnOn(npc, player);
    }
};

const bathes = (player: Player, setsUpon: () => void): DialogueTree => [
    player => [Mood.confused, `You're right, it's time for my yearly bath.`],
    text => `The guardian splashes holy water over you.`,
    guardian => [Mood.happy, `You have been cleansed!`],
    guardian => [Mood.angry, `Lucien must not get hold of the staff! He would become too powerful!`],
    guardian => [
        Mood.neutral,
        `Hast thou come across the undead necromancer? It was he that raised an army of the undead against Varrock a generation ago. If you know where he is you can help us defeat him.`,
    ],
    options => [
        `Ok! I'll help!`,
        [
            execute(() => goesFrom(player, Stage.crossedLava, Stage.helpsArmadyl)),
            player => [Mood.happy, `Ok! I'll help!`],
            guardian => [Mood.happy, `So he is close by?`],
            player => [Mood.happy, `Yes!`],
            guardian => [
                Mood.sad,
                `He must be gaining in power again. If you can defeat him he will be banished from this plane for a while. You will need this pendant to attack him.`,
            ],
            execute(() => givesPendant(player)),
            item => [ARMADYLS_PENDANT, `The guardian has given you a pendant.`, IN_BOX],
        ],
        `No! I shall not turn against my employer!`,
        [
            player => [Mood.angry, `No! I shall not turn against my employer!`],
            guardian => [Mood.angry, `Fool! You will die for your sins!`],
            execute(setsUpon),
        ],
        `I need time to think.`,
        [player => [Mood.confused, `I need time to think.`], guardian => [Mood.neutral, `Linger a while and be at peace.`]],
    ],
];

const isCalledFool = (setsUpon: () => void): DialogueTree => [
    options => [
        `How dare you call me a fool!`,
        [
            player => [Mood.angry, `How dare you call me a fool! I will work for whom I want!`],
            guardian => [Mood.angry, `We must cleanse the temple!`],
            execute(setsUpon),
        ],
        `I just thought of something I must do!`,
        [
            player => [Mood.confused, `I just thought of something I must do!`],
            guardian => [Mood.angry, `An agent of evil cannot be allowed to leave!`],
            execute(setsUpon),
        ],
        `You're right, it's time for my yearly bath.`,
        [leadTo(player => bathes(player, setsUpon))],
    ],
];

const seeksStaff = (setsUpon: () => void): DialogueTree => [
    player => [Mood.neutral, `I seek the Staff of Armadyl.`],
    guardian => [
        Mood.neutral,
        `We are the guardians of the staff, our fathers were guardians and our fathers' fathers before that. Why dost thou seek it?`,
    ],
    options => [
        `Lucien will give me a grand reward for it!`,
        [
            player => [Mood.neutral, `Lucien will give me a grand reward for it!`],
            guardian => [Mood.angry, `Thou art working for that spawn of evil?! Fool! You must be cleansed to save your soul!`],
            ...isCalledFool(setsUpon),
        ],
        `Give it to me!`,
        [player => [Mood.angry, `Give it to me!`], guardian => [Mood.angry, `The staff is sacred! You will not have it!`]],
        `I collect rare and powerful artefacts.`,
        [
            player => [Mood.neutral, `I collect rare and powerful artefacts.`],
            guardian => [Mood.angry, `Your worldly greed has darkened your soul!`],
        ],
    ],
];

const isInTheWay = (setsUpon: () => void): DialogueTree => [
    player => [Mood.angry, `Out of my way fool!`],
    guardian => [Mood.angry, `I may be a fool but I will not step aside!`],
    options => [
        `Why not?!`,
        [player => [Mood.angry, `Why not?!`], guardian => [Mood.neutral, `Only members of our order are allowed to handle the staff.`]],
        `Then you must die!`,
        [player => [Mood.angry, `Then you must die!`], execute(setsUpon)],
        `You're right, I will go now.`,
        [
            player => [Mood.sad, `You're right, I will go now.`],
            guardian => [Mood.neutral, `That is a wise decision. Stay a  while and let your soul be cleansed!`],
        ],
    ],
];

const whatTheyAre = (setsUpon: () => void): DialogueTree => [
    player => [Mood.neutral, `What are your kind and what are you doing here?`],
    guardian => [
        Mood.neutral,
        `We are the Guardians of Armadyl. We have kept the temple safe for many ages. The evil in the dungeons seek what lies here. The Mahjarrat are the worse.`,
    ],
    options => [
        `What is the Armadyl?`,
        [
            player => [Mood.confused, `What is the Armadyl?`],
            guardian => [
                Mood.happy,
                `Armadyl is the god we serve. We have been charged with guarding his sacred arctifacts until he requires them.`,
            ],
            options => [
                `Ah ok, thanks.`,
                [player => [Mood.confused, `Ah ok, thanks.`], guardian => [Mood.happy, `Go in peace.`]],
                `Someone told me there were only three gods.`,
                [
                    player => [Mood.confused, `Someone told me there were only three gods. Saradomin, Zamorak and Guthix.`],
                    guardian => [Mood.angry, `Saradominists. Bleh. They only acknowledge those three. There are at least twenty gods!`],
                ],
            ],
        ],
        `Who are the Mahjarrat?`,
        [
            player => [Mood.confused, `Who are the Mahjarrat?`],
            guardian => [
                Mood.angry,
                `They are ancient and powerful beings! They are very evil! It is said that they once dominated this plane of existence, Zamorak was supposedly of their blood. They are far fewer in number now.`,
            ],
            guardian => [
                Mood.angry,
                `Some still have presence in this world in their liche forms. Mahjarrat such as Lucien and Azzanadra would become very powerful if they came into possession of the Staff of Armadyl.`,
            ],
            options => [
                `Did you say Lucien?`,
                [
                    player => [Mood.confused, `Did you say Lucien? It was Lucien that asked me to get the staff!`],
                    guardian => [Mood.angry, `You are a fool to be working for Lucien! Your soul must be cleansed to save you!`],
                    ...isCalledFool(setsUpon),
                ],
                `I hope you're doing a good job then!`,
                [
                    player => [Mood.neutral, `I hope you're doing a good job then!`],
                    guardian => [Mood.happy, `Do not fear! We are devoted to our charge!`],
                ],
            ],
        ],
        `Wow! You must be really old!`,
        [
            player => [Mood.happy, `Wow! You must be really old!`],
            guardian => [Mood.neutral, `No! I am not old! My family has guarded the staff for many generations.`],
        ],
    ],
];

const meetsPilgrim = (setsUpon: () => void): DialogueTree => [
    guardian => [
        Mood.neutral,
        `Thou hast ventured deep into the tunnels, you have reached the temple of our master. It is many ages since a pilgrim has come here.`,
    ],
    options => [
        `I seek the Staff of Armadyl.`,
        seeksStaff(setsUpon),
        `Out of my way fool!`,
        isInTheWay(setsUpon),
        `What are your kind and what are you doing here?`,
        whatTheyAre(setsUpon),
    ],
];

const HURRY: DialogueTree[number] = guardian => [Mood.sad, `Hurry friend! Time is against us!`];
const asksAfterLucien = (player: Player): DialogueTree => [
    guardian => [Mood.neutral, `Have you killed Lucien?`],
    ...(owns(player, ARMADYLS_PENDANT)
        ? [player => [Mood.neutral, `Not yet.`], HURRY]
        : [
              player => [Mood.sad, `Not yet, I've lost the pendant you gave me!`],
              HURRY,
              execute(() => givesPendant(player)),
              item => [ARMADYLS_PENDANT, `The guardian has given you a pendant.`, IN_BOX],
          ]),
];

/** Old School's (its transcript of the Guardian of Armadyl): Lost City has nothing for whoever comes back after Lucien's fall. UNVERIFIED (CQ-117). */
const thanks = (player: Player): DialogueTree => [
    player => [Mood.happy, `I have defeated Lucien!`],
    guardian => [Mood.happy, `Well done friend! He will not be able to return for a while, this is good news!`],
    ...(player.inventory.has(ARMADYLS_PENDANT) || player.isItemEquipped(ARMADYLS_PENDANT)
        ? [player => [Mood.happy, `Great. Thanks for the pendant.`]]
        : [
              options => [
                  `Can I have another pendant?`,
                  [
                      player => [Mood.quiz, `Can I have another pendant?`],
                      ...(player.bank.has(ARMADYLS_PENDANT)
                          ? [guardian => [Mood.neutral, `I'm sure you've got one stored somewhere.`]]
                          : [
                                execute(() => givesPendant(player)),
                                item => [ARMADYLS_PENDANT, `The guardian gives you another pendant.`, IN_BOX],
                                player => [Mood.happy, `Cheers. Catch you later.`],
                            ]),
                  ],
                  `See you around.`,
                  [player => [Mood.neutral, `See you around.`]],
              ],
          ]),
];

export const talkToGuardian = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage === Stage.helpsArmadyl) {
        await talksWith(player, npc, () => asksAfterLucien(player));
    } else if (player.inventory.has(STAFF)) {
        await talksWith(player, npc, setsUpon => [
            guardian => [Mood.angry, `Halt! You will not leave here with the Staff of Armadyl!`],
            execute(setsUpon),
        ]);
    } else if (stage === DONE.forLucien || player.isItemEquipped(LUCIENS_PENDANT) || owns(player, STAFF)) {
        await talksWith(player, npc, setsUpon => [
            guardian => [Mood.angry, `Thou is a foul agent of Lucien! Such an agent must die!`],
            execute(setsUpon),
        ]);
    } else if (stage === DONE.forArmadyl) {
        await talksWith(player, npc, () => thanks(player));
    } else if (stage === Stage.crossedLava) {
        await talksWith(player, npc, meetsPilgrim);
    }
};

const SEES_WITHIN = 5;
const whoSees = ({ position, instance }: Player): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(position, SEES_WITHIN * 2 + 1, instance.instanceId)
        .find(npc => GUARDIANS.includes(npc.key) && npc.exists && !isDying(npc) && hasLineOfSight(position, npc.position, 1, 1, instance));

/** The staff is for whoever nobody sees take it, once. */
export const guardsTheStaff: PickupRule = (player, itemId) => {
    if (itemId !== gameId(STAFF)) {
        return undefined;
    }
    if (isDone(player)) {
        return ['You have completed the quest of the Temple of Ikov.'];
    }
    if (stageOf(player) === Stage.helpsArmadyl) {
        return ['You decide not to steal the staff as you have agreed to help the Guardians.'];
    }
    if (owns(player, STAFF)) {
        return ['I already have the staff.'];
    }
    const guardian = whoSees(player);
    if (guardian) {
        guardian.say('That is not thine to take!');
        turnOn(guardian, player);
        return [];
    }
    return undefined;
};
