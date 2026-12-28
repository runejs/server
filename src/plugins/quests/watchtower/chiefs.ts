import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { showStage } from '@plugins/objects/staged-object';
import { tilesApart } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Asked, Stage, count, countOf, has, isDone, note, stageOf } from './stages';
import { type AtItsEnd, goesFor, talksWith } from './talk';
import { Crystal, DRAGON_BONES, OGS_GOLD, Part, TOBANS_KEY, TOOTH, gives, holds, swaps } from './things';

/** The three chiefs who have a part each of the relic, and Gorad, whose tooth one of them wants: og.rs2, grew.rs2, toban.rs2 and gorad.rs2. */
export const OG = 'rs:og';
export const GREW = 'rs:grew';
export const TOBAN = 'rs:toban';
export const GORAD = 'rs:gorad';
const STRIKES = 359;

/** The ogres about a camp, called to its chief's side. */
const GUARDSMAN = 'rs:ogre:115';
const HEARD_WITHIN = 5;
const callsGuards = (player: Player): void =>
    activeWorld.npcList.forEach(npc => {
        const isCalled =
            npc?.key === GUARDSMAN &&
            npc.exists &&
            !isDying(npc) &&
            npc.position.level === player.position.level &&
            tilesApart(npc.position, player.position) <= HEARD_WITHIN;
        if (isCalled) {
            goesFor(npc, player);
        }
    });

// --- Og ---

const ofGold = (player: Player): DialogueTree => [
    npc => [Mood.neutral, `Where my gold from dat dirty Toban?`],
    leadTo(() =>
        holds(player, OGS_GOLD)
            ? [
                  player => [Mood.happy, `I have your gold.`],
                  execute(() => {
                      if (swaps(player, OGS_GOLD, Part.og)) {
                          note(player, 'helpedOg');
                      }
                  }),
                  npc => [
                      Mood.happy,
                      `Well well, the little rat has got it!\nTake this to show little rat is a friend to the ogres.\nHahahahaha!`,
                  ],
                  item => [Part.og, `The ogre gives you part of a horrible statue.`],
              ]
            : [
                  options => [
                      `I have your gold.`,
                      [
                          player => [Mood.happy, `I have your gold.`],
                          npc => [Mood.angry, `No you don't!\nIf you want to impress me,\nget da gold I asked for!`],
                      ],
                      `I haven't got it yet.`,
                      [
                          player => [Mood.sad, `I haven't got it yet.`],
                          npc => [Mood.angry, `Don't come back until you have it,\nunless you wanna be on tonight's menu!`],
                      ],
                      `I have lost the key!`,
                      [
                          player => [Mood.sad, `I have lost the key!`],
                          leadTo(() =>
                              holds(player, TOBANS_KEY)
                                  ? [
                                        npc => [Mood.angry, `Oh yeah? What's dat den?`],
                                        player => [Mood.confused, `Oh yeah, I've got it right here.`],
                                        npc => [Mood.angry, `Stoopid!`],
                                    ]
                                  : [
                                        execute(() => gives(player, TOBANS_KEY)),
                                        npc => [Mood.angry, `Stoopid! Take another and don't lose it!`],
                                    ],
                          ),
                      ],
                  ],
              ],
    ),
];
const og = (player: Player, atItsEnd: AtItsEnd): DialogueTree => {
    if (has(player, 'helpedOg')) {
        return [
            npc => [Mood.bored, `It's the little rat again.`],
            options => [
                `Do you have any other tasks for me?`,
                [
                    player => [Mood.neutral, `Do you have any other tasks for me?`],
                    npc => [Mood.bored, `No, I have no more tasks for you, now go away.`],
                ],
                `I have lost the relic part you gave me.`,
                [
                    player => [Mood.sad, `I have lost the relic part you gave me.`],
                    leadTo(() =>
                        holds(player, Part.og)
                            ? [npc => [Mood.angry, `Are you blind? I can see you got it even from here!`]]
                            : [
                                  execute(() => gives(player, Part.og)),
                                  npc => [Mood.angry, `Grrr, why do I bother?\nIt's a good job I got another part.`],
                              ],
                    ),
                ],
            ],
        ];
    }
    if (has(player, 'metOg')) {
        return ofGold(player);
    }
    return [
        npc => [Mood.confused, `Why you here little rat?`],
        options => [
            `I seek entrance to the city of ogres.`,
            [
                player => [Mood.neutral, `I seek entrance to the city of ogres.`],
                npc => [Mood.angry, `You got no business there!`],
                npc => [Mood.neutral, `Just a minute... Maybe if you did something for me, I might help you get in.`],
                player => [Mood.quiz, `What can I do to help an ogre?`],
                npc => [
                    Mood.neutral,
                    `South-east of here der is more ogres -\nthe name of the chieftain is Toban.\nHe stole gold from me\nand I want it back!`,
                ],
                execute(() => {
                    note(player, 'metOg');
                    gives(player, TOBANS_KEY);
                }),
                npc => [Mood.neutral, `Here is a key to the chest it's in.\nIf you bring it here,\nI may reward you...`],
            ],
            `I have come to kill you.`,
            [
                player => [Mood.angry, `I have come to kill you!`],
                execute(() => callsGuards(player)),
                npc => [Mood.angry, `Kill me, eh?\nYou shall be crushed like the vermin you are!\nGuards!`],
            ],
        ],
    ];
};
export const talkToOg = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage < Stage.showedNails || stage >= Stage.hasRelic) {
        player.sendMessage(`He's busy; try him another time.`);
        return;
    }
    await talksWith(player, npc, atItsEnd => og(player, atItsEnd));
};

// --- Grew ---

const HIS_CRYSTAL = `I've lost the crystal you gave me.`;
const HIS_PART = `I've lost the relic part you gave me.`;
const MORE = `Can I do anything else for you?`;
const afterTooth = (player: Player): DialogueTree => {
    const partLost: DialogueTree = [
        player => [Mood.sad, HIS_PART],
        leadTo(() =>
            holds(player, Part.grew)
                ? [npc => [Mood.angry, `You lie to me, morsel!`]]
                : [
                      execute(() => gives(player, Part.grew)),
                      npc => [Mood.angry, `Stupid morsel, I have another.\nTake it and go now before I lose my temper.`],
                  ],
        ),
    ];
    return [
        npc => [Mood.angry, `What are you doing here, morsel?`],
        options => [
            MORE,
            [player => [Mood.neutral, MORE], npc => [Mood.angry, `I have nothing left for you but the cooking pot!`]],
            ...(has(player, 'partOfGrew') ? [] : [HIS_PART, partLost]),
            HIS_CRYSTAL,
            [
                player => [Mood.sad, HIS_CRYSTAL],
                leadTo(() =>
                    holds(player, Crystal.grew)
                        ? [npc => [Mood.angry, `How dare you lie to me morsel! I will grind you up for my bread!`]]
                        : [
                              execute(() => gives(player, Crystal.grew)),
                              npc => [Mood.neutral, `I suppose you want another?\nI suppose just this once I could give you my copy...`],
                          ],
                ),
            ],
        ],
    ];
};
const ofTooth = (player: Player): DialogueTree => [
    npc => [Mood.neutral, `The morsel is back.\nDoes it have our tooth for us?`],
    leadTo(() =>
        holds(player, TOOTH)
            ? [
                  execute(() => {
                      if (swaps(player, TOOTH, Part.grew, Crystal.grew)) {
                          count(player, 'grew', Asked.given);
                      }
                  }),
                  player => [Mood.happy, `I have it.`],
                  npc => [Mood.happy, `That'll annoy Gorad lots! Heheheheh!`],
                  npc => [Mood.happy, `Here's a token of my gratitude: some old gem I stole from Gorad, and an old part of a statue.`],
                  items => [Part.grew, Crystal.grew, `You get part of a horrible statue... and one of the crystals!`],
              ]
            : [
                  player => [Mood.neutral, `Err, I don't have it.`],
                  npc => [Mood.angry, `Morsel, you dare to return without the tooth!\nEither you are stoopid, or wants to be eaten!`],
              ],
    ),
];
const meetsGrew = (player: Player): DialogueTree => [
    npc => [Mood.angry, `What do you want, little morsel?\nYou would look good on my plate!`],
    player => [Mood.neutral, `I want to enter the city of ogres.`],
    npc => [Mood.happy, `Hah! I should eat you instead!`],
    options => [
        `Don't eat me; I can help you.`,
        [
            player => [Mood.shock, `Don't eat me; I can help you.`],
            npc => [Mood.bored, `What can a morsel like you do for me?`],
            player => [Mood.happy, `I am a mighty adventurer,\nslayer of monsters and user of magic powers.`],
            npc => [Mood.neutral, `Well, well, perhaps the morsel can help after all...`],
            execute(() => count(player, 'grew', Asked.waits)),
            npc => [
                Mood.happy,
                `If you t'ink you're tough,\nfind Gorad, my enemy to the south-east,\nand knock one of his teeth out!\nHeheheheh!`,
            ],
        ],
        `You will have to kill me first.`,
        [
            player => [Mood.angry, `You will have to kill me first.`],
            execute(() => callsGuards(player)),
            npc => [Mood.angry, `That's not tricky - guards!`],
        ],
    ],
];
export const talkToGrew = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (isDone(player)) {
        player.sendMessage('The ogre is not interested in you anymore.');
        return;
    }
    if (stageOf(player) < Stage.showedNails) {
        player.sendMessage('The ogre has nothing to say to you at the moment.');
        return;
    }
    const asked = countOf(player, 'grew');
    await talksWith(player, npc, () => [meetsGrew, ofTooth, afterTooth][asked](player));
};

// --- Toban, and his chest ---

const ofBones = (player: Player): DialogueTree => [
    npc => [Mood.happy, `Hahaha! Small thing returns.\nDid you bring the dragon bone?`],
    leadTo(() =>
        holds(player, DRAGON_BONES)
            ? [
                  execute(() => {
                      if (swaps(player, DRAGON_BONES, Part.toban)) {
                          note(player, 'helpedToban');
                      }
                  }),
                  player => [Mood.happy, `When I say I will get something, I get it!`],
                  npc => [Mood.happy, `Hahaha! Small thing has done it.\nToban is glad, take this...`],
                  item => [Part.toban, `The ogre gives you part of a statue.`],
              ]
            : [player => [Mood.neutral, `I don't have what you want.`], npc => [Mood.neutral, `Then you shall get nothing from me!`]],
    ),
];
const DIE = `Die, creature!`;
const toban = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree => {
    if (has(player, 'helpedToban')) {
        return [
            npc => [Mood.bored, `The small thing returns; what do you want now?`],
            options => [
                `I seek another task.`,
                [
                    player => [Mood.neutral, `I seek another task.`],
                    npc => [Mood.shifty, `Have you arrived for dinner?\nHahaha! Be gone, small thing!`],
                ],
                `I can't find the relic part you gave me.`,
                [
                    player => [Mood.sad, `I can't find the relic part you gave me.`],
                    leadTo(() =>
                        holds(player, Part.toban)
                            ? [npc => [Mood.angry, `Small thing, you lie to me!\nI always says that small things are big trouble.`]]
                            : [
                                  execute(() => gives(player, Part.toban)),
                                  npc => [Mood.bored, `Small thing, how could you be so careless?\nHere, take this one.`],
                              ],
                    ),
                ],
            ],
        ];
    }
    if (has(player, 'metToban')) {
        return ofBones(player);
    }
    const dies: DialogueTree = [
        player => [Mood.angry, DIE],
        npc => [Mood.happy, `Hahaha! It t'inks it's a match for Toban, does it?`],
        atItsEnd(() => {
            npc.playAnimation(STRIKES);
            dealDamage(player, { damage: 5, atOnce: true });
        }),
    ];
    return [
        npc => [Mood.confused, `What do you want, small thing?`],
        options => [
            `I seek entrance to the city of ogres.`,
            [
                player => [Mood.neutral, `I seek entrance to the city of ogres.`],
                npc => [Mood.happy, `Hahaha! You'll never get in there.`],
                player => [Mood.neutral, `I'll find a way, trust me.`],
                npc => [Mood.neutral, `Bold words for a t'ing so small.`],
                options => [
                    `I could do something for you...`,
                    [
                        player => [Mood.neutral, `I could do something for you...`],
                        npc => [Mood.happy, `Hahaha! This creature t'inks it can help me!\nI would eat you now, but for your puny size.`],
                        execute(() => note(player, 'metToban')),
                        npc => [
                            Mood.neutral,
                            `Prove to me your might:\nbring me the bones of an adult dragon to chew on,\nand I'll eat them, not you.`,
                        ],
                    ],
                    DIE,
                    dies,
                ],
            ],
            DIE,
            dies,
        ],
    ];
};
export const talkToToban = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage >= Stage.hasRelic) {
        player.sendMessage('The ogre is not interested in you anymore.');
    } else if (stage >= Stage.showedNails) {
        await talksWith(player, npc, atItsEnd => toban(player, npc, atItsEnd));
    } else {
        player.sendMessage('He is busy at the moment.');
    }
};

/** What each of them waits for, held out: as if they had been spoken to. */
export const paysChief = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    const isAwaited = {
        [OG]: has(player, 'metOg') && !has(player, 'helpedOg') && ofGold,
        [GREW]: countOf(player, 'grew') === Asked.waits && ofTooth,
        [TOBAN]: has(player, 'metToban') && !has(player, 'helpedToban') && ofBones,
    }[npc.key];
    if (isAwaited) {
        await talksWith(player, npc, () => isAwaited(player));
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};

const OPEN_CHEST = 378;
const STANDS_OPEN = 20;
const opensForGold = async ({ player, object }: Pick<ObjectInteractionAction, 'player' | 'object'>): Promise<void> => {
    void showStage(player.instance, object, OPEN_CHEST, STANDS_OPEN);
    player.playSound('rs:sound/chest_open');
    if (holds(player, OGS_GOLD)) {
        player.sendMessage('You have already got the stolen gold.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        await dialogue([player], [text => `There is something in there.\nBut you don't have the free space to hold it.`]);
        return;
    }
    gives(player, OGS_GOLD);
    await dialogue([player], [item => [OGS_GOLD, `You find a stash of gold inside.`]]);
};
/** With the key in the pack it opens at a click, and keeps the key. */
export const opensTobansChest = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (swaps(player, TOBANS_KEY)) {
        player.sendMessage('You use the key Og gave you.');
        await opensForGold(action);
        return;
    }
    player.sendMessage('The chest is locked.');
    await dialogue([player], [player => [Mood.quiz, `I think I need a key of some sort.`]]);
};
export const keyOnTobansChest = opensForGold;

// --- Gorad ---

const ownsTooth = (player: Player): boolean => holds(player, TOOTH) || player.bank.has(TOOTH);
const wantsHisTooth = (player: Player): boolean => countOf(player, 'grew') === Asked.waits;
setAttackRule(
    'watchtower:gorad',
    (player, target) => {
        if (!isNpc(target) || target.key !== GORAD) {
            return undefined;
        }
        if (!wantsHisTooth(player)) {
            return `You don't need to fight him now.`;
        }
        return ownsTooth(player) ? 'You have already got his tooth.' : undefined;
    },
    { everySwing: true },
);

const UGLY = `A big, ugly creature.`;
const STRANGER = `I don't know who you are.`;
export const talkToGorad = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (wantsHisTooth(player)) {
        await talksWith(player, npc, atItsEnd => [
            player => [Mood.happy, `I've come to knock your teeth out!`],
            npc => [Mood.angry, `You shut your face! I smack you till you dead and sorry!`],
            atItsEnd(() => goesFor(npc, player)),
        ]);
    } else if (stageOf(player) >= Stage.showedNails) {
        await talksWith(player, npc, atItsEnd => [
            player => [Mood.happy, `Hello!`],
            npc => [Mood.shifty, `You know who I is?`],
            options => [
                UGLY,
                [
                    player => [Mood.happy, UGLY],
                    npc => [Mood.angry, `I hit you!`],
                    atItsEnd(() => dealDamage(player, { damage: 12, atOnce: true })),
                ],
                STRANGER,
                [player => [Mood.bored, STRANGER], npc => [Mood.angry, `I am Gorad, and you are tiny.\nGo now and I won't chase you!`]],
            ],
        ]);
    } else {
        player.sendMessage('Gorad is busy; try again later.');
    }
};
export const goradFalls = ({ killer }: NpcDeathAction): void => {
    if (!killer || !isPlayer(killer) || !wantsHisTooth(killer) || !killer.inventory.hasSpace() || ownsTooth(killer)) {
        return;
    }
    killer.sendMessage('Gorad has gone.');
    gives(killer, TOOTH);
    // Not waited for: he lies there for as long as this hook has not come to its end
    void dialogue([killer], [item => [TOOTH, `He's dropped a tooth; I'll keep that!`]]);
};
