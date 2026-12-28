import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { type DoubleDoorLeaves, onDoorAxis, swingDoubleDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Glide, Sound, glide, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { Asked, Stage, count, countOf, has, note, reaches, stageOf, stateOf, update } from './stages';
import { type AtItsEnd, goesFor, talksWith } from './talk';
import { DEATH_RUNE, GOLD_BAR, Part, RELIC, ROCK_CAKE, SKAVID_MAP, gives, holds, swaps } from './things';

/**
 * Who keeps the ways of Gu'Tanoth: the two gates, the low wall, and the guards in its streets with their riddle. ogre_guard.rs2 and city_guard.rs2. They ask of who
 * goes in, and of nobody on the way out.
 */
export const GATE_GUARD = 'rs:ogre_guard:859';
export const GOLD_GUARD = 'rs:ogre_guard:858';
export const WALL_GUARD = 'rs:ogre_guard:860';
export const CITY_GUARD = 'rs:city_guard';
const STRIKES = 359;

/** Lost City has them speak within six tiles, and nothing at all happens at the gate if they have strolled further. */
const SPEAKS_WITHIN = 12;
const HILL = new Position(2546, 3065, 0);
const BELOW_WALL = new Position(2523, 2998, 0);
const pushesOut = (player: Player, line: string, to: Position): void => {
    player.sendMessage(line);
    player.teleport(to.copy());
};
const downHill = (player: Player): void => pushesOut(player, 'The guard pushes you back down the hill.', HILL);
const outOfCity = (player: Player): void => pushesOut(player, 'The guard pushes you outside the city.', HILL);
const belowWall = (player: Player): void => pushesOut(player, 'The guard pushes you out of the city.', BELOW_WALL);

interface Gate extends DoubleDoorLeaves {
    guard: string;
    mayPass: (player: Player) => boolean;
    talk: (player: Player, atItsEnd: AtItsEnd) => DialogueTree;
    /** The leaf the guard opens for who has just been let by, and the tile behind it. */
    leaf: Position;
    inside: Position;
}
const isKnownAtGate = (player: Player): boolean => stageOf(player) >= Stage.gaveRelic;
const isKnownForGold = (player: Player): boolean => stateOf(player).gold === Asked.given;

const letsBy = (player: Player, { left, leaf, inside, ...gate }: Gate): void => {
    const { object: door } =
        [left, gate.right].map(id => activeWorld.findObjectAtLocation(player, id, leaf)).find(({ object }) => object) ?? {};
    player.teleport(inside.copy());
    player.playSound('rs:sound/grate_open');
    if (door) {
        swingDoubleDoor(player, door, { left, ...gate });
    }
};

const provesFriendship = (player: Player, atItsEnd: AtItsEnd): DialogueTree => [
    npc => [Mood.quiz, `Well, what proof of friendship did you bring?`],
    leadTo(() =>
        // Of who found the relic without the wizard there is nobody: it is he who puts it together
        holds(player, RELIC)
            ? [
                  player => [Mood.happy, `I have a relic from a chieftan!`],
                  execute(() => reaches(player, Stage.gaveRelic)),
                  npc => [Mood.happy, `It's got the statue of Dalgroth.\nWelcome to Gu'Tanoth,\nfriend of the ogres.`],
                  atItsEnd(() => letsBy(player, NORTH_WEST)),
              ]
            : [
                  player => [Mood.sad, `I don't have anything.`],
                  npc => [Mood.angry, `Why have you returned with no proof of companionship? Back to whence you came!`],
                  atItsEnd(() => downHill(player)),
              ],
    ),
];
const atGate = (player: Player, atItsEnd: AtItsEnd): DialogueTree => {
    if (isKnownAtGate(player)) {
        return [npc => [Mood.neutral, `It's the small creature;\nyou may pass.`]];
    }
    if (has(player, 'toldOfRelic')) {
        return provesFriendship(player, atItsEnd);
    }
    return [
        npc => [
            Mood.angry,
            `Stop, creature! Only ogres and their friends allowed in this city. Show me a sign of companionship, like a lost relic or somefing, and you may pass`,
        ],
        npc => [Mood.happy, `Until then, back to whence you came!`],
        atItsEnd(() => {
            note(player, 'toldOfRelic');
            downHill(player);
        }),
    ];
};
const NORTH_WEST: Gate = {
    left: 2788,
    right: 2789,
    leftOpen: 1562,
    rightOpen: 1563,
    guard: GATE_GUARD,
    mayPass: isKnownAtGate,
    talk: atGate,
    leaf: new Position(2504, 3062, 0),
    inside: new Position(2503, 3062, 0),
};

const forGold = (player: Player, atItsEnd: AtItsEnd): DialogueTree => {
    switch (stateOf(player).gold) {
        case Asked.given:
            return [npc => [Mood.neutral, `I know you, creature; you may pass.`]];
        case Asked.waits:
            return [
                npc => [Mood.quiz, `Creature, did you bring me the gold?`],
                leadTo(() =>
                    holds(player, GOLD_BAR)
                        ? [
                              player => [Mood.happy, `Here it is!`],
                              execute(() => {
                                  if (swaps(player, GOLD_BAR)) {
                                      update(player, { gold: Asked.given });
                                  }
                              }),
                              npc => [Mood.happy, `It's brought it! On your way.`],
                              atItsEnd(() => letsBy(player, SOUTH_EAST)),
                          ]
                        : [
                              player => [Mood.sad, `No, I don't have it.`],
                              npc => [Mood.angry, `No gold, no passage.\nGet out of this city!`],
                              atItsEnd(() => outOfCity(player)),
                          ],
                ),
            ];
        default:
            return [
                npc => [Mood.angry, `Halt! You cannot pass here.`],
                player => [Mood.happy, `I am a friend to ogres.`],
                npc => [Mood.angry, `You will be my friend only with gold.\nBring me a bar of pure gold and I will let you pass.`],
                execute(() => update(player, { gold: Asked.waits })),
                npc => [Mood.angry, `For now - begone!`],
                atItsEnd(() => outOfCity(player)),
            ];
    }
};
const SOUTH_EAST: Gate = {
    left: 2786,
    right: 2787,
    leftOpen: 1562,
    rightOpen: 1563,
    guard: GOLD_GUARD,
    mayPass: isKnownForGold,
    talk: forGold,
    leaf: new Position(2549, 3028, 0),
    inside: new Position(2549, 3027, 0),
};
const GATES = [NORTH_WEST, SOUTH_EAST];
export const GATE_LEAVES = GATES.flatMap(({ left, right }) => [left, right]);

export const opensGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const gate = GATES.find(({ left, right }) => left === object.objectId || right === object.objectId)!;
    const isEntering = onDoorAxis(player, object);
    if (!isEntering || gate.mayPass(player)) {
        await walkThroughDoubleDoor(player, object, gate, isEntering, 'rs:sound/iron_door_open');
        return;
    }
    const guard = npcNear(player, gate.guard, SPEAKS_WITHIN);
    if (guard) {
        await talksWith(player, guard, atItsEnd => gate.talk(player, atItsEnd));
    }
};
export const talkToGateGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const { talk } = GATES.find(({ guard }) => guard === npc.key)!;
    await talksWith(player, npc, atItsEnd => talk(player, atItsEnd));
};
export const showsGateGuard = async ({ player, npc, item: { itemId } }: ItemOnNpcAction): Promise<void> => {
    if (isKnownAtGate(player)) {
        await talksWith(player, npc, () => [npc => [Mood.neutral, `Don't need anything from you, creature.`]]);
    } else if (itemId === gameId(RELIC)) {
        await talksWith(player, npc, atItsEnd => provesFriendship(player, atItsEnd));
    } else if (Object.values(Part).some(key => gameId(key) === itemId)) {
        await talksWith(player, npc, atItsEnd => [
            npc => [Mood.angry, `What's this thing?\nIt looks a bit like our Dalgroth...\nbut it's in bits... Go away!`],
            atItsEnd(() => downHill(player)),
        ]);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};
/** Who has given him gold before goes in at the sight of more, and keeps it. */
export const goldForGuard = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    if (isKnownForGold(player)) {
        letsBy(player, SOUTH_EAST);
    } else {
        await talksWith(player, npc, atItsEnd => forGold(player, atItsEnd));
    }
};

// --- The low wall ---

const STEP_OVER = 839;
const goesOverWall = (player: Player, wall: { x: number; y: number }): Promise<void> => {
    const way = player.position.x < wall.x ? 1 : -1;
    return onObstacle(player, async () => {
        await pDelay(0);
        player.sendMessage('You climb over the low wall.');
        player.playSound(Sound.CLIMB_WALL);
        const over = new Position(wall.x + way, wall.y, player.position.level);
        await glide(player, STEP_OVER, 30, over, 30, 90, way > 0 ? Glide.EAST : Glide.WEST, 2);
    });
};
const WALL_X = 2507;
/** Over it at once for who stands before it; from further off they walk there and climb it themselves. */
const maySendOver = async (player: Player): Promise<void> => {
    const { x, y } = player.position;
    if (x === WALL_X - 1 && [3011, 3012].includes(y)) {
        await goesOverWall(player, { x: WALL_X, y });
    }
};

const givesCake = (player: Player, atItsEnd: AtItsEnd): DialogueTree => [
    execute(() => {
        if (swaps(player, ROCK_CAKE)) {
            count(player, 'wall', Asked.given);
        }
    }),
    player => [Mood.neutral, `How about this?`],
    npc => [Mood.happy, `Well, well, look at this.\nMy favourite: rock cake!\nOkay, we will let it through.`],
    atItsEnd(() => maySendOver(player)),
];
const GOING = `Okay, okay, I'm going.`;
const TIRED = `I tire of ogres; prepare to die!`;
const FRIEND = `But I am a friend to ogres...`;
const atWall = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree => {
    switch (countOf(player, 'wall')) {
        case Asked.given:
            return [npc => [Mood.neutral, `It's that creature again.\nThis time we will let it go.`]];
        case Asked.waits:
            return [
                npc => [Mood.neutral, `Stop, creature! Oh it's you.\nWell, what have you got for us, then?`],
                leadTo(() =>
                    holds(player, ROCK_CAKE)
                        ? givesCake(player, atItsEnd)
                        : [
                              player => [Mood.sad, `I didn't bring anything.`],
                              npc => [Mood.angry, `Didn't bring anything!\nIn that case shove off!`],
                              atItsEnd(() => belowWall(player)),
                          ],
                ),
            ];
        default:
            return [
                npc => [Mood.angry, `Oi! Where do you think you are going?\nYou are for the cooking pot!`],
                options => [
                    FRIEND,
                    [
                        player => [Mood.quiz, FRIEND],
                        execute(() => count(player, 'wall', Asked.waits)),
                        npc => [Mood.neutral, `Prove it to us with a gift.\nGet us something from the market.`],
                        player => [Mood.quiz, `Like what?`],
                        npc => [Mood.happy, `Surprise us...`],
                    ],
                    `Not if I can help it.`,
                    [
                        player => [Mood.shock, `Not if I can help it.`],
                        npc => [Mood.angry, `You can help by being tonight's dinner,\nor you can go away. Now, which shall it be?`],
                        options => [
                            GOING,
                            [
                                player => [Mood.sad, GOING],
                                npc => [Mood.happy, `Back to whence you came!`],
                                atItsEnd(() => belowWall(player)),
                            ],
                            TIRED,
                            [player => [Mood.bored, TIRED], npc => [Mood.angry, `Grrrrr!`], atItsEnd(() => goesFor(npc, player))],
                        ],
                    ],
                ],
            ];
    }
};
export const climbsWall = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.position.x > object.x || countOf(player, 'wall') === Asked.given) {
        await goesOverWall(player, object);
        return;
    }
    const guard = npcNear(player, WALL_GUARD, SPEAKS_WITHIN);
    if (guard) {
        await talkToWallGuard({ player, npc: guard });
    }
};
export const talkToWallGuard = ({ player, npc }: Pick<NpcInteractionAction, 'player' | 'npc'>): Promise<void> =>
    talksWith(player, npc, atItsEnd => atWall(player, npc, atItsEnd));

export const showsWallGuard = ({ player, npc, item: { itemId } }: ItemOnNpcAction): Promise<void> =>
    talksWith(player, npc, atItsEnd => {
        if (itemId === gameId(ROCK_CAKE)) {
            return countOf(player, 'wall') === Asked.waits
                ? givesCake(player, atItsEnd)
                : [player => [Mood.confused, `Why am I giving this cake to an ogre?`]];
        }
        if (itemId === gameId(RELIC)) {
            return [
                npc => [Mood.angry, `It's a relic, what of it?`],
                execute(() => {
                    player.forceChat('Ow!');
                    player.sendMessage('The guard gives you a smack around the head.');
                }),
                npc => [Mood.angry, `Bring me something good next time!`],
            ];
        }
        return [
            npc => [Mood.angry, `Uh? What do you seek to gain by giving me this rubbish?`],
            atItsEnd(() => {
                npc.playAnimation(STRIKES);
                dealDamage(player, { damage: 2, atOnce: true });
            }),
        ];
    });

// --- The riddle ---

const KILLER = `I am an ogre killer come to destroy you!`;
const PASSAGE = `I seek passage into the skavid caves.`;
const RIDDLE: DialogueTree = [
    npc => [Mood.neutral, `I want you to bring me an item:\nI will give you all the letters of this item,\nyou work out what it is...`],
    npc => [
        Mood.neutral,
        `My first is in days, but not in years,\nMy second is in evil, and also in tears,\nMy third is in all, but not in none,\nMy fourth is in hot, but not in sun.`,
    ],
    npc => [
        Mood.neutral,
        `My fifth is in heaven, and also in hate,\nMy sixth is in fearing, but not in fate,\nMy seventh is in plush, but not in place.`,
    ],
    npc => [Mood.neutral, `My eighth is in nine, but not in eight,\nMy last is in earth, and also in great.`],
    npc => [
        Mood.neutral,
        `My whole is an object, that magic will make,\nIt brings wrack and ruin to all in its wake...\nNow how long I wonder, will this riddle take?`,
    ],
];
const inStreets = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree => {
    if (stageOf(player) < Stage.solvedRiddle) {
        return [
            npc => [Mood.angry, `Grrrr, what business you got here?`],
            player => [Mood.neutral, `I am on an errand.`],
            npc => [Mood.confused, `So what you want with me?`],
            options => [
                KILLER,
                [player => [Mood.happy, KILLER], npc => [Mood.angry, `I would like to see you try!`], atItsEnd(() => goesFor(npc, player))],
                PASSAGE,
                [
                    player => [Mood.neutral, PASSAGE],
                    npc => [Mood.quiz, `Is that so... You humour me small thing. Answer this riddle and I will help you...`],
                    execute(() => {
                        if (stageOf(player) === Stage.gaveRelic) {
                            reaches(player, Stage.heardRiddle);
                        }
                    }),
                    ...RIDDLE,
                ],
            ],
        ];
    }
    return [
        npc => [Mood.bored, `What is it?`],
        options => [
            `Do you have any other riddles for me?`,
            [
                player => [Mood.neutral, `Do you have any other riddles for me?`],
                npc => [Mood.happy, `Yes, what looks good on a plate with salad?`],
                options => [
                    `I don't know...`,
                    [
                        player => [Mood.confused, `I don't know...`],
                        // With the bracket: Lost City has it so on purpose
                        npc => [Mood.angry, `You! Now go, and bother me no more.)`],
                    ],
                    `A nice pizza?`,
                    [player => [Mood.happy, `A nice pizza?`], npc => [Mood.angry, `Grr! Think you are a comedian, eh?\nGet lost!`]],
                ],
            ],
            `I have lost the map you gave me.`,
            [
                player => [Mood.sad, `I have lost the map you gave me.`],
                leadTo(() =>
                    holds(player, SKAVID_MAP)
                        ? [npc => [Mood.angry, `Are you blind? What is that you are carrying?`], player => [Mood.shifty, `Oh, that map...`]]
                        : [
                              npc => [Mood.bored, `What's the point?\nTake this copy and bother me no more!`],
                              execute(() => gives(player, SKAVID_MAP)),
                          ],
                ),
            ],
        ],
    ];
};
export const talkToCityGuard = ({ player, npc }: NpcInteractionAction): Promise<void> =>
    talksWith(player, npc, atItsEnd => inStreets(player, npc, atItsEnd));

/**
 * The riddle's answer.
 *
 * UNVERIFIED (MT-92): that he listens to nobody who has not shown the relic. Lost City takes the rune at any stage, of who has not begun the quest too, and jumps to
 * where the riddle is solved: the gold of the south-east gate brings anybody to him. A film of the rune given early would settle it.
 */
export const answersRiddle = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage < Stage.gaveRelic || stage > Stage.heardRiddle || !swaps(player, DEATH_RUNE, SKAVID_MAP)) {
        player.sendMessage('The guard is not listening to you.');
        return;
    }
    reaches(player, Stage.solvedRiddle);
    await talksWith(player, npc, atItsEnd => [
        player => [Mood.happy, `I worked it out!`],
        npc => [Mood.happy, `Well, well. The imp has done it!\nThanks for the rune;\nThis is what you be needing...`],
        atItsEnd(() => player.sendMessage('The guard gives you a map.')),
    ]);
};
