import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { turnOn } from '@plugins/combat/core/turn-on';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { makesRoomAt } from '@plugins/quests/makes-room';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { ARMOUR, COMPLETE, HAZEEL, SCROLL, Stage, goesFrom, isForHazeel, owns, stageOf } from './stages';

/**
 * Alomone, his cultists and Hazeel himself: alomone.rs2 and hazeel_cultist.rs2. The words of the end are the film's (NqgES3kGOHI, 4 March 2007),
 * which has two of Lost City's boxes otherwise: "reading the scroll" and "at you directly". The rest is in the later games'
 * transcripts too, but for four lines; the faces, and every tick of the end the film does not show, are Lost City's: UNVERIFIED (CQ-118).
 */
const talksTo = async ({ player, npc }: NpcInteractionAction, key: string, tree: (sets: () => void) => DialogueTree): Promise<boolean> => {
    let isAngered = false;
    const over = await dialogue(
        [player, { npc, key }],
        tree(() => (isAngered = true)),
    );
    if (over && isAngered) {
        turnOn(npc, player);
    }
    return over;
};

const cultistSays =
    (player: Player) =>
    (setsUpon: () => void): DialogueTree => {
        const forHazeel = isForHazeel(player);
        switch (stageOf(player)) {
            case Stage.pouredPoison:
                return [
                    player => [Mood.neutral, `Hiya.`],
                    cultist => [Mood.neutral, `Hello. Oh, are you new?`],
                    player => [Mood.neutral, `That's right.`],
                    cultist => [
                        Mood.neutral,
                        `Well, it's always good to have a new recruit. Soon we shall retrive Hazeels' scroll and the ritual to revive him can begin!`,
                    ],
                ];
            case Stage.tookSide:
                return [
                    player => [Mood.neutral, `Hello there.`],
                    ...(forHazeel
                        ? [
                              cultist => [
                                  Mood.angry,
                                  `Leave me alone, can't you see I'm busy? We have a lot to do preparing for the imminent return of Lord Hazeel`,
                              ],
                          ]
                        : [
                              cultist => [
                                  Mood.confused,
                                  `What? How did you get in here? Who are you and why do you come here? It doesn't matter, you will not live long enough to tell anyone of our hideout!`,
                              ],
                              execute(setsUpon),
                          ]),
                ];
            case Stage.didTask:
            case Stage.gaveOrFound:
                if (!forHazeel) {
                    return [
                        player => [Mood.neutral, `Hello there.`],
                        cultist => [Mood.confused, `What? An intruder? HERE? How did you get in here? You must leave! NOW!`],
                    ];
                }
                return stageOf(player) === Stage.didTask
                    ? [
                          player => [Mood.neutral, `Hello there.`],
                          cultist => [
                              Mood.neutral,
                              `Well hello! Until we have retrieved the scroll of Hazeel we cannot resurrect our master. You must find it and bring it to us.`,
                          ],
                      ]
                    : [
                          player => [Mood.neutral, `Hello.`],
                          cultist => [
                              Mood.neutral,
                              `Welcome back adventurer! Since you have brought us the scroll of Hazeel we can now perform the resurrection ceremony! Soon our master will return!`,
                          ],
                      ];
            case COMPLETE:
                return [
                    player => [Mood.neutral, `Hello.`],
                    ...(forHazeel
                        ? [
                              cultist => [
                                  Mood.neutral,
                                  `The adventurer returns. We await the return of our Lord from his business in the north here, so that we may wreak vengeance on his enemies.`,
                              ],
                              cultist => [
                                  Mood.neutral,
                                  `I bow before you in honour for your efforts in bringing Lord Hazeel back to this realm to lead us into glory once more!`,
                              ],
                          ]
                        : [
                              cultist => [
                                  Mood.angry,
                                  `It's the meddler! The one who blew Jones' cover! I don't know why you came to this place but it is here that you will die.`,
                              ],
                              execute(setsUpon),
                          ]),
                ];
            default:
                return [
                    player => [Mood.neutral, `Hi.`],
                    cultist => [
                        Mood.confused,
                        `What? Who are you and why did you come here? It doesn't matter, leave now adventurer. While you still can.`,
                    ],
                ];
        }
    };
export const talkToCultist = async (action: NpcInteractionAction): Promise<void> => {
    await talksTo(action, 'cultist', cultistSays(action.player));
};

const HAZEEL_RISES = 801;
/**
 * In his coffin, which lies on 2606 to 2608,9668, and out in front of it. The movement carries him nearly a tile the way he looks and sets him
 * down there, by the 435's own frames: facing north he comes out over the edge. Lost City has him on the second at once, "to be confirmed",
 * whence he would climb in. UNVERIFIED (CQ-118): the tick in which he is out.
 */
const IN_COFFIN = new Position(2607, 9668, 0);
const BEFORE_COFFIN = new Position(2607, 9669, 0);
const STAYS_AT_MOST = 100;
const SMOKE = { id: 86, height: 124 };

const ritual = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yep. Got it right here.`],
    alomone => [Mood.happy, `FINALLY! Quickly, give it to me and I will begin the ritual!`],
    text => `You hand Alomone the scroll of Hazeel.`,
    alomone => [
        Mood.happy,
        `Yes... YES! With the words contained within this scroll our Lord shall return to this realm and bring destruction to our enemies!`,
    ],
    alomone => [Mood.happy, `Watch adventurer, and witness the glorious rebirth of Hazeel!`],
    alomone => [
        Mood.neutral,
        `Lord Hazeel... Lord Zamorak... I call upon the powers of evil... The forces of chaos... The strength of hatred...`,
    ],
    alomone => [
        Mood.neutral,
        `Sentente sillaberi junque dithmento! Ia! Ia! dextrimon encanto! termando... imcando... solly enty rando... sentente! Ia! Ia! Indenti zaggarati g'thxa!`,
    ],
    text => `Alomone continues to recite the scroll. It is a language you have never heard and do not understand at all.`,
    alomone => [
        Mood.neutral,
        `Dintenta! Sententa! Retenta! Q'exjta! Ia! Sottottott! Ia! Dysmenta junque fammatio svelken! Sottey! Sentey! SOLOMENT!`,
    ],
    // Nobody may be in front of the coffin when he comes out of it
    execute(() => void makesRoomAt(BEFORE_COFFIN, player)),
    text => `As Alomone finishes reading the scroll you hear a shrill scream emanate from Hazeel's coffin.`,
];
const rebirth: DialogueTree = [
    hazeel => [
        Mood.neutral,
        `My loyal followers. I have pride in you all. Never did I expect to return to this land and I see I have much to attend to.`,
    ],
    hazeel => [
        Mood.neutral,
        `Soon this world will cower once more at the name Hazeel, and my fury will blaze across mine enemies just as my loyal followers gain their rewards.`,
    ],
    text => `Hazeel turns to look at you directly.`,
    hazeel => [
        Mood.neutral,
        `Adventurer. I know that thy efforts were principal in my return to this plane of existence. I offer you my thanks directly.`,
    ],
    hazeel => [
        Mood.neutral,
        `You may not be a follower of Zamorak directly but your cunning and treachery mark you as a friend to the Mahjarrat. Rest assured; I will call on your assistance again.`,
    ],
    hazeel => [
        Mood.neutral,
        `Weak as I am now, my strength shall return, and my followers will be greatly rewarded when my powers peak once more. Join me in my cause as my servant, and all`,
    ],
    hazeel => [
        Mood.neutral,
        `the riches of this plane shall be yours to share, in domination over all who oppose my kind. You would be wise to pledge yourself now while you still may.`,
    ],
    player => [Mood.angry, `I serve nobody but myself.`],
    hazeel => [
        Mood.neutral,
        `Your insolence shall be overlooked this time for I am in truth in your debt. Come close: I shall reward you with wealth such as you deserve.`,
    ],
    hazeel => [
        Mood.neutral,
        `Although your true reward will be later, when Zamorak and I, together, lay waste to this miserable planet, and you are spared as an ally to us.`,
    ],
    text => `Hazeel gives you some coins. They seem to be extremely ancient.`,
    hazeel => [
        Mood.neutral,
        `And now I must leave you loyal subjects for time is short, and I have many pressing matters to address before I may make my return. I must leave now, and head Northwards`,
    ],
    hazeel => [
        Mood.neutral,
        `to join my fellow mahjarrat and regain my strength and powers. I shall return when I am ready to fight my enemies and much blood shall flow across these lands!`,
    ],
    text => `The cultists let out a mighty cheer`,
];

const goesInTime = async (hazeel: Npc): Promise<void> => {
    await schedule(STAYS_AT_MOST);
    if (hazeel.exists) {
        hazeel.despawn();
    }
};

/** Three ticks over the edge, on the floor before it with the next, and three more until he speaks. */
const climbsOut = async (player: Player, hazeel: Npc): Promise<boolean> => {
    hazeel.playAnimation(HAZEEL_RISES);
    if (!(await waitsThere(player, 1))) {
        return false;
    }
    void makesRoomAt(BEFORE_COFFIN, player);
    if (!(await waitsThere(player, 0))) {
        return false;
    }
    await makesRoomAt(BEFORE_COFFIN, player);
    if (!hazeel.exists) {
        return false;
    }
    hazeel.stopAnimation();
    hazeel.teleport(BEFORE_COFFIN.copy());
    return waitsThere(player, 2);
};

/** Lord Hazeel out of his coffin. Once he has risen the quest is done, however the talk with him ends; whoever leaves is paid all the same. */
const hazeelRises = async (player: Player): Promise<void> => {
    // Whoever has come there since
    await makesRoomAt(BEFORE_COFFIN, player);
    if (!player.inWorld) {
        // Gone before he came: the scroll is still theirs
        return;
    }
    const hazeel = await activeWorld.spawnNpc(HAZEEL, IN_COFFIN.copy(), 'NORTH', 0, player.instance, { respawn: false });
    const isOver = evenIfTheyLeave(player, () => {
        if (hazeel.exists) {
            hazeel.despawn();
        }
        if (stageOf(player) === Stage.gaveOrFound && player.removeFirstItem(SCROLL) !== -1) {
            goesFrom(player, Stage.gaveOrFound, 'complete');
        }
    });
    void goesInTime(hazeel);
    try {
        if (await climbsOut(player, hazeel)) {
            await dialogue([player, { npc: hazeel, key: 'hazeel' }], rebirth);
        }
        if (await waitsThere(player, 2)) {
            hazeel.instance.playGraphic(hazeel.position, SMOKE.id, SMOKE.height);
            await waitsThere(player, 1);
        }
    } catch {
        // Gone from the world: paid by the leaving
    } finally {
        isOver();
    }
};

const alomoneSays =
    (player: Player) =>
    (setsUpon: () => void): DialogueTree => {
        const forHazeel = isForHazeel(player);
        switch (stageOf(player)) {
            case Stage.tookSide:
                return forHazeel
                    ? [player => [Mood.neutral, `Hello.`], alomone => [Mood.angry, `Can't you see I'm busy???`]]
                    : [
                          alomone => [Mood.angry, `How did YOU get in here?`],
                          player => [Mood.sad, `I've come for the Carnillean family armour. Hand it over, or face the consequences.`],
                          alomone => [
                              Mood.angry,
                              `I thought I made it clear to the butler you could not be allowed to interfere with our mission. The incompetent fool must be going soft.`,
                          ],
                          player => [
                              Mood.confused,
                              `So the butler's part of your sordid little cult huh? Why is it ALWAYS the butler? I should have known...`,
                          ],
                          alomone => [Mood.angry, `Well you won't live long enough to tell anyone! DIE!!!`],
                          execute(setsUpon),
                      ];
            case Stage.pouredPoison:
                return [
                    player => [Mood.neutral, `Hi there.`],
                    alomone => [
                        Mood.neutral,
                        `Well well well... So we have a new recruit. Clivet told me of your desire to join us in our glorious task to resurrect the mighty Hazeel from his slumber.`,
                    ],
                    alomone => [
                        Mood.neutral,
                        `To accomplish this, we require the ancient words of summoning which will restore his shattered body, so that he can bring vengeance upon his enemies.`,
                    ],
                    alomone => [
                        Mood.neutral,
                        `Hazeel in his mighty cunning anticipated that he might be defeated and secured within his home somewhere a powerful magical scroll that could restore him.`,
                    ],
                    alomone => [
                        Mood.neutral,
                        `The words to this powerful enchantment are hidden within the Carnillean mansion, right under the nose of his unsuspecting foes. We already have an agent in place there`,
                    ],
                    alomone => [
                        Mood.neutral,
                        `in their Butler Jones, a faithful follower to Hazeel. His loyalty to Hazeel is beyond questioning, yet he has been unsuccessful in locating the scroll containing the spell so far.`,
                    ],
                    alomone => [
                        Mood.neutral,
                        `Go back to the mansion, and assist us in finding this enchantment, so that together we can restore Hazeel to his true power and glory!`,
                    ],
                    execute(() => goesFrom(player, Stage.pouredPoison, Stage.didTask)),
                ];
            case Stage.didTask:
                return [
                    player => [Mood.neutral, `Hello Alomone.`],
                    ...(forHazeel
                        ? [
                              alomone => [Mood.neutral, `Hazeel has waited long enough to return! It is IMPERATIVE you find that spell!`],
                              player => [Mood.neutral, `Yeah yeah yeah, I'm on it, I'm ON it.`],
                          ]
                        : [
                              alomone => [
                                  Mood.angry,
                                  `Out of my way idiot! We are preparing matters your puny mind could not hope to understand!`,
                              ],
                          ]),
                ];
            case Stage.gaveOrFound:
                return [
                    player => [Mood.neutral, `Hi.`],
                    ...(!forHazeel
                        ? [alomone => [Mood.angry, `I have no time to waste with the likes of you do-gooder.`]]
                        : [
                              alomone => [Mood.quiz, `Have you brought me the scroll of restoration to complete the ritual?`],
                              ...(player.inventory.has(SCROLL)
                                  ? ritual(player)
                                  : [
                                        player => [Mood.sad, `Nope, sorry.`],
                                        alomone => [
                                            Mood.neutral,
                                            `You must find it and bring it to me! Without it we cannot resurrect Hazeel and our efforts to do so will fail!`,
                                        ],
                                    ]),
                          ]),
                ];
            case COMPLETE:
                return [
                    player => [Mood.neutral, `Hello again.`],
                    ...(forHazeel
                        ? [
                              alomone => [
                                  Mood.happy,
                                  `Now Lord Hazeel is returned unto us we await his strength to return so that we may smite our enemies!`,
                              ],
                              player => [Mood.neutral, `Hey, good for you.`],
                          ]
                        : [
                              alomone => [Mood.angry, `You have crossed my path too many times intruder. Leave or face my wrath.`],
                              player => [Mood.neutral, `Yeah, whatever.`],
                          ]),
                ];
            default:
                return [player => [Mood.neutral, `Hello.`], alomone => [Mood.angry, `What? An intruder? Kill him!`], execute(setsUpon)];
        }
    };

export const talkToAlomone = async (action: NpcInteractionAction): Promise<void> => {
    const { player } = action;
    const bringsScroll = stageOf(player) === Stage.gaveOrFound && isForHazeel(player) && player.inventory.has(SCROLL);
    if ((await talksTo(action, 'alomone', alomoneSays(player))) && bringsScroll && player.inventory.has(SCROLL)) {
        await hazeelRises(player);
    }
};

const LIES_FOR = 200;
/** The armour he has on him, for whoever came for it and has it not: as often as it is lost, until Ceril has it back. */
export const alomoneIsKilled: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || isForHazeel(killer)) {
        return;
    }
    const stage = stageOf(killer);
    if (stage < Stage.tookSide || stage >= Stage.gaveOrFound || owns(killer, ARMOUR)) {
        return;
    }
    goesFrom(killer, Stage.tookSide, Stage.didTask);
    npc.instance.spawnWorldItem({ itemId: gameId(ARMOUR), amount: 1 }, npc.position.copy(), { owner: killer, expires: LIES_FOR });
};
