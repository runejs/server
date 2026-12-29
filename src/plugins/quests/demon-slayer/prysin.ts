import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, walkOver } from '@plugins/skills/agility/obstacles';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import {
    PRYSIN,
    PRYSIN_KEY,
    PRYSIN_PRESENTING,
    ROVIN_KEY,
    SILVERLIGHT,
    Stage,
    TRAIBORN_KEY,
    carries,
    lostSwordOf,
    ownsBrightSilverlight,
    ownsSilverlight,
    setStage,
    stageOf,
} from './stages';

/**
 * Sir Prysin in Varrock Palace: the keys, and Silverlight out of its case. The rework's lines are the OSRS wiki
 * transcript's, 2009scape's SirPyrsinDialogue and capture 1843 (his last lines: "So how are you doing with getting
 * the keys?" to "Now go kill that demon!"), with 2009scape's "Gypsy Aris" where OSRS later says "Aris"; the moods
 * 2004scape's sir_prysin.rs2, as are his lines after the quest, which the rework left alone.
 *
 * Silverlight comes out of its case as OSRS recorded it (capture 1843, t10051-10067): Prysin at the case (17428, on
 * varbit 2567) opens it (demon_silverlight_open, the case opening after him), holds the sword out (qip_ds_presenting_sword_middle, as NPC 4657), and hands it over
 * (qip_ds_presenting_sword_end) while the player takes it (qip_ds_recieving_silverlight) and the sword glints
 * (spot anim 778, qip_ds_sword_glint_spotanim).
 */
const CASE = { objectId: 17428, x: 3204, y: 3469, level: 0, type: 4, orientation: 3 } as LandscapeObject;
const CASE_OPENS = 4596;
/** Prysin at the case, the player behind him (capture 1843, t10051), after his two ticks' walk. */
const PRYSIN_AT_CASE = new Position(3204, 3469, 0);
const PLAYER_AT_CASE = new Position(3204, 3470, 0);
const WALK_TICKS = 2;
const FACING_CASE = new Position(3204, 3468, 0);
const OPEN_ANIMATION = 4597;
const TAKING_ANIMATION = 4598;
const TURNING_ANIMATION = 4606;
const PRESENTING_ANIMATION = 4607;
const PRESENTED_ANIMATION = 4608;
const RECEIVING_ANIMATION = 4604;
/** Capture 1843, t10066. */
const GLINT = { id: 778, height: 0, delay: 0 } as const;
/** He opens the case 19 client cycles into its tick, with its sound. */
const OPENING_DELAY = 19;
const UNLOCK_SOUND = 'rs:sound/cupboard_open';
const CASE_SOUND = 'rs:sound/casket_open';
const SWORD_SOUND = 'rs:sound/equip_silverlight';

type Label =
    | 'aris'
    | 'stillAlive'
    | 'silverlight'
    | 'problem'
    | 'keys'
    | 'keyMenu'
    | 'prysinKey'
    | 'drain'
    | 'rovin'
    | 'wizard'
    | 'goHunting';

const parts = (player: Player): Parts<Label> => {
    const menu = (goTo: GoTo<Label>, labels: [string, Label][]): DialogueTree => [
        options => labels.flatMap(([text, label]) => [text, [goTo(label)]]),
    ];
    return {
        aris: goTo => [
            player => [Mood.neutral, `Gypsy Aris said I should come and talk to you.`],
            prysin => [
                Mood.neutral,
                `Gypsy Aris? Is she still alive? I remember her from when I was pretty young. Well what do you need to talk to me about?`,
            ],
            options => [`I need to find Silverlight.`, [goTo('silverlight')], `Yes, she is still alive.`, [goTo('stillAlive')]],
        ],
        stillAlive: goTo => [
            player => [Mood.happy, `Yes she is still alive. She lives right outside the castle!`],
            prysin => [
                Mood.neutral,
                `Oh, is that the same gypsy? I would have thought she would have died by now. She was pretty old when I was a lad.`,
            ],
            prysin => [Mood.neutral, `Anyway, what can I do for you?`],
            goTo('silverlight'),
        ],
        silverlight: goTo => [
            player => [Mood.neutral, `I need to find Silverlight.`],
            prysin => [Mood.neutral, `What do you need to find that for?`],
            player => [Mood.neutral, `I need it to fight Delrith.`],
            prysin => [Mood.neutral, `Delrith? I thought the world was rid of him, thanks to my great-grandfather.`],
            options => [
                `Well, the gypsy's crystal ball seems to think otherwise.`,
                [
                    player => [Mood.neutral, `Well the gypsy's crystal ball seems to think otherwise.`],
                    prysin => [Mood.neutral, `Well if the ball says so, I'd better help you.`],
                    goTo('problem'),
                ],
                `He's back and unfortunately I've got to deal with him.`,
                [
                    player => [Mood.sad, `He's back and unfortunately I've got to deal with him.`],
                    prysin => [
                        Mood.neutral,
                        `You don't look up to much. I suppose Silverlight may be good enough to carry you through though.`,
                    ],
                    goTo('problem'),
                ],
            ],
        ],
        problem: goTo => [
            prysin => [Mood.neutral, `The problem is getting Silverlight.`],
            player => [Mood.sad, `You mean you don't have it?`],
            prysin => [
                Mood.neutral,
                `Oh I do have it, but it is so powerful that the king made me put it in a special box which needs three different keys to open it. That way it won't fall into the wrong hands.`,
            ],
            options => [
                `So give me the keys!`,
                [player => [Mood.angry, `So give me the keys!`], prysin => [Mood.sad, `Um, well, it's not so easy.`], goTo('keys')],
                `And why is this a problem?`,
                [player => [Mood.neutral, `And why is this a problem?`], goTo('keys')],
            ],
        ],
        keys: goTo => [
            prysin => [Mood.neutral, `I kept one of the keys. I gave the other two to other people for safe keeping.`],
            prysin => [Mood.neutral, `One I gave to Rovin, the captain of the palace guard.`],
            prysin => [Mood.neutral, `I gave the other to the wizard Traiborn.`],
            // 2004scape's ^demon_key_hunt, from the keys named on
            execute(() => {
                if (stageOf(player) === Stage.talkedAris) {
                    setStage(player, Stage.keyHunt);
                }
            }),
            goTo('keyMenu'),
        ],
        keyMenu: goTo =>
            menu(goTo, [
                [`Can you give me your key?`, 'prysinKey'],
                [`Where can I find Captain Rovin?`, 'rovin'],
                [`Where does the wizard live?`, 'wizard'],
            ]),
        prysinKey: goTo => [
            player => [Mood.neutral, `Can you give me your key?`],
            prysin => [Mood.sad, `Um.... ah....`],
            prysin => [Mood.sad, `Well there's a problem there as well.`],
            prysin => [
                Mood.sad,
                `I managed to drop the key in the drain just outside the palace kitchen. It is just inside and I can't reach it.`,
            ],
            ...menu(goTo, [
                [`So what does the drain lead to?`, 'drain'],
                [`Where can I find Captain Rovin?`, 'rovin'],
                [`Where does the wizard live?`, 'wizard'],
            ]),
        ],
        drain: goTo => [
            player => [Mood.neutral, `So what does the drain connect to?`],
            prysin => [Mood.neutral, `It is the drain for the drainpipe running from the sink in the kitchen down to the palace sewers.`],
            ...menu(goTo, [
                [`Where can I find Captain Rovin?`, 'rovin'],
                [`Where does the wizard live?`, 'wizard'],
                [`Well I'd better go key hunting.`, 'goHunting'],
            ]),
        ],
        rovin: goTo => [
            player => [Mood.neutral, `Where can I find Captain Rovin?`],
            prysin => [Mood.neutral, `Captain Rovin lives at the top of the guards' quarters in the north-west wing of this palace.`],
            ...menu(goTo, [
                [`Can you give me your key?`, 'prysinKey'],
                [`Where does the wizard live?`, 'wizard'],
                [`Well I'd better go key hunting.`, 'goHunting'],
            ]),
        ],
        wizard: goTo => [
            player => [Mood.neutral, `Where does the wizard live?`],
            prysin => [Mood.neutral, `Wizard Traiborn?`],
            prysin => [
                Mood.neutral,
                `He is one of the wizards who lives in the tower on the little island just off the south coast. I believe his quarters are on the first floor of the tower.`,
            ],
            ...menu(goTo, [
                [`Can you give me your key?`, 'prysinKey'],
                [`Where can I find Captain Rovin?`, 'rovin'],
                [`Well I'd better go key hunting.`, 'goHunting'],
            ]),
        ],
        goHunting: () => [player => [Mood.happy, `Well I'd better go key hunting.`], prysin => [Mood.happy, `Ok, goodbye.`]],
    };
};

/** Before the keys: who he is, and, sent by Aris, the way into the rest (`onAris`). */
const strangers = (stage: number, onAris: () => void): DialogueTree => [
    prysin => [Mood.neutral, `Hello, who are you?`],
    options => [
        `I am a mighty adventurer. Who are you?`,
        [
            player => [Mood.neutral, `I am a mighty adventurer, who are you?`],
            prysin => [Mood.neutral, `I am Sir Prysin. A bold and famous knight of the realm.`],
        ],
        `I'm not sure, I was hoping you could tell me.`,
        [player => [Mood.confused, `I was hoping you could tell me.`], prysin => [Mood.neutral, `Well I've never met you before.`]],
        ...(stage === Stage.talkedAris ? [`Gypsy Aris said I should come and talk to you.`, [execute(onAris)]] : []),
    ],
];

/** The keys the player has with them, as they tell Prysin (the OSRS transcript's lines for one or two). */
export const keysReport = (has: { traiborn: boolean; rovin: boolean; drain: boolean }): string => {
    if (has.traiborn && has.rovin) {
        return `I've got the keys from Wizard Traiborn and Captain Rovin.`;
    }
    if (has.rovin && has.drain) {
        return `I've got the key from Captain Rovin and the one that you dropped down the drain.`;
    }
    if (has.traiborn && has.drain) {
        return `I've got the key from Wizard Traiborn and the one that you dropped down the drain.`;
    }
    if (has.rovin) {
        return `I've got the key from Captain Rovin.`;
    }
    if (has.traiborn) {
        return `I've got the key from Wizard Traiborn.`;
    }
    if (has.drain) {
        return `I've got the key which you dropped down the drain.`;
    }
    return `I haven't found any of them yet.`;
};

const allKeys = (player: Player): boolean => carries(player, TRAIBORN_KEY) && carries(player, ROVIN_KEY) && carries(player, PRYSIN_KEY);

/**
 * To the case, as recorded (1843, t10049-10051): Prysin turns from the player and walks two ticks towards it, and is then put
 * before it as the player comes up behind him, two tiles in a tick.
 */
// UNVERIFIED (CQ-55): what happens when they talk elsewhere in the room, for he wanders: recorded only with him three tiles from
// the case and the player two from theirs. He walks the same two ticks here, and a player further off than two tiles is put there. A recording would settle it.
const goToTheCase = async (player: Player, npc: Npc): Promise<void> => {
    npc.haltRandomMovement();
    npc.face(null);
    npc.walkingQueue.clear();
    npc.walkingQueue.valid = true;
    npc.walkingQueue.scripted = true;
    npc.walkingQueue.add(PLAYER_AT_CASE.x, PLAYER_AT_CASE.y);
    await activeWorld.ticks(WALK_TICKS);
    npc.teleport(PRYSIN_AT_CASE);
    npc.face(FACING_CASE);
    const { x, y } = player.position;
    const [dx, dy] = [PLAYER_AT_CASE.x - x, PLAYER_AT_CASE.y - y];
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 2) {
        await walkOver(player, dx, dy, 'run');
    } else {
        player.teleport(PLAYER_AT_CASE);
        await activeWorld.ticks(1);
    }
    // Turned to him once: nothing holds the player's look while he opens the case (1843, t10051-10075)
    player.face(PRYSIN_AT_CASE);
};

/**
 * Silverlight out of its case and into the player's hands, the recording's ticks: the keys go and the sword comes as
 * Prysin holds it out, and the case stands empty from then on.
 */
const presentSilverlight = async (player: Player, npc: Npc): Promise<boolean> => {
    await goToTheCase(player, npc);
    await activeWorld.ticks(1);
    npc.playAnimation({ id: OPEN_ANIMATION, delay: OPENING_DELAY });
    player.playSound(UNLOCK_SOUND, 1, OPENING_DELAY);
    await activeWorld.ticks(5);
    player.personalInstance.animateGameObject(CASE, CASE_OPENS);
    player.playSound(CASE_SOUND);
    await activeWorld.ticks(3);
    if (!activeWorld.playerOnline(player) || !allKeys(player)) {
        npc.resumeWandering();
        return false;
    }
    for (const key of [TRAIBORN_KEY, ROVIN_KEY, PRYSIN_KEY]) {
        player.removeFirstItem(key);
    }
    player.giveItem(SILVERLIGHT);
    setStage(player, Stage.silverlight);
    npc.transformInto(PRYSIN_PRESENTING);
    npc.playAnimation(TAKING_ANIMATION);
    await activeWorld.ticks(3);
    npc.face(player);
    npc.playAnimation(TURNING_ANIMATION);
    await activeWorld.ticks(1);
    npc.playAnimation(PRESENTING_ANIMATION);
    await activeWorld.ticks(1);
    npc.transformInto(PRYSIN);
    npc.playAnimation(PRESENTED_ANIMATION);
    player.playAnimation(RECEIVING_ANIMATION);
    player.playGraphics(GLINT);
    player.playSound(SWORD_SOUND);
    npc.resumeWandering();
    return true;
};

const keyHunt = async (player: Player, npc: Npc): Promise<void> => {
    const participants = [player, { npc, key: 'prysin' }];
    if (allKeys(player)) {
        let handedOver = false;
        const asked = await dialogue(participants, [
            prysin => [Mood.neutral, `So how are you doing with getting the keys?`],
            player => [Mood.happy, `I've got all three keys!`],
            prysin => [Mood.happy, `Excellent! Now I can give you Silverlight.`],
        ]);
        if (!asked) {
            return;
        }
        // Held until the sword is theirs, as the script's own waits hold a player
        await onObstacle(player, async () => {
            handedOver = await presentSilverlight(player, npc);
        });
        if (!handedOver) {
            return;
        }
        await dialogue(participants, [
            item => [SILVERLIGHT, `Sir Prysin hands you a very shiny sword.`],
            prysin => [Mood.neutral, `That sword belonged to my great-grandfather. Make sure you treat it with respect!`],
            prysin => [Mood.happy, `Now go kill that demon!`],
        ]);
        return;
    }
    const report = keysReport({
        traiborn: carries(player, TRAIBORN_KEY),
        rovin: carries(player, ROVIN_KEY),
        drain: carries(player, PRYSIN_KEY),
    });
    let remind = false;
    const asked = await dialogue(participants, [
        prysin => [Mood.neutral, `So how are you doing with getting the keys?`],
        player => [Mood.neutral, report],
        options => [
            `Can you remind me where all the keys were again?`,
            [player => [Mood.neutral, `Can you remind me where all the keys were again?`], execute(() => (remind = true))],
            `I'm still looking.`,
            [player => [Mood.neutral, `I'm still looking.`], prysin => [Mood.neutral, `Ok, tell me when you've got them all.`]],
        ],
    ]);
    if (asked && remind) {
        await converse(participants, parts(player), 'keys');
    }
};

const sortedDemon = (player: Player): DialogueTree => {
    if (ownsBrightSilverlight(player)) {
        return [
            prysin => [Mood.neutral, `Have you sorted that demon out yet?`],
            player => [Mood.happy, `No, not yet.`],
            prysin => [Mood.neutral, `Well get on with it. He'll be pretty powerful when he gets to full strength.`],
        ];
    }
    return [
        prysin => [Mood.neutral, `Have you sorted that demon out yet?`],
        player => [Mood.sad, `Not yet. And I, um, lost Silverlight.`],
        execute(() => giveOrDrop(player, { itemId: gameId(SILVERLIGHT), amount: 1 })),
        prysin => [Mood.neutral, `Yes, I know, someone returned it to me. Take better care of it this time.`],
    ];
};

/** After the quest: 2004scape's lines, with its price for another Silverlight. */
const wellDone = (player: Player): DialogueTree => {
    const { itemKey, name, price } = lostSwordOf(player);
    const boast: DialogueTree = [
        player => [Mood.neutral, `Yes, that's right.`],
        prysin => [Mood.happy, `A good job well done.`],
        player => [Mood.happy, `Thank you.`],
    ];
    if (ownsSilverlight(player)) {
        return [prysin => [Mood.happy, `Hello. I've heard you stopped the demon, well done!`], ...boast];
    }
    return [
        prysin => [Mood.happy, `Hello. I've heard you stopped the demon, well done!`],
        options => [
            `Yes, that's right.`,
            boast,
            `Yes, although I'm afraid I've lost ${name}.`,
            [
                player => [Mood.neutral, `Yes, although I'm afraid I've lost ${name}.`],
                prysin => [
                    Mood.angry,
                    `Yes, news of your carelessness is as widespread as news of your victory. Fortunately for you, ${name} has come back into my possession.`,
                ],
                options => [
                    `Phew, that's a relief!`,
                    [player => [Mood.neutral, `Phew, that's a relief!`]],
                    `Is there any chance of me borrowing it again?`,
                    [
                        player => [Mood.neutral, `Is there any chance of me borrowing it again?`],
                        prysin => [
                            Mood.neutral,
                            `I won't give it away that easily again. It's far too important to be treated so disrespectfully.`,
                        ],
                        prysin => [
                            Mood.neutral,
                            `If you wish to make use of ${name} again, it will cost you ${price} gold pieces. Maybe that will encourage you to look after it.`,
                        ],
                        options => [
                            `No way, it's not worth that much.`,
                            [player => [Mood.neutral, `No way, it's not worth that much.`]],
                            `Okay, I'll pay.`,
                            [
                                player => [Mood.neutral, `Okay, I'll pay.`],
                                ...(coinsHeld(player) >= price
                                    ? [
                                          execute(() => {
                                              if (coinsHeld(player) >= price && !ownsSilverlight(player)) {
                                                  payCoins(player, price);
                                                  giveOrDrop(player, { itemId: gameId(itemKey), amount: 1 });
                                              }
                                          }),
                                          prysin => [Mood.neutral, `May you make good use of it.`],
                                      ]
                                    : [prysin => [Mood.angry, `You don't even have enough money.`]]),
                            ],
                        ],
                    ],
                ],
            ],
        ],
    ];
};

export const talkToPrysin: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const participants = [player, { npc, key: 'prysin' }];
    if (stage === 'complete') {
        await dialogue(participants, wellDone(player));
    } else if (stage === Stage.silverlight) {
        await dialogue(participants, sortedDemon(player));
    } else if (stage >= Stage.keyHunt) {
        await keyHunt(player, npc);
    } else {
        let aris = false;
        if (
            (await dialogue(
                participants,
                strangers(stage, () => (aris = true)),
            )) &&
            aris
        ) {
            await converse(participants, parts(player), 'aris');
        }
    }
};
