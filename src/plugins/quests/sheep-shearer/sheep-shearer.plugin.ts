import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { animationIds } from '@engine/world/config/animation-ids';
import { schedule } from '@engine/world/task';
import { callOffRetreat, retreat } from '@plugins/combat/core/retreat';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { SHEEP_SHEARER_JOURNAL } from './journal';

/**
 * Sheep Shearer as reworked on 22 March 2006 (OSRS wiki): Fred the Farmer wants 20 balls of wool, and The Thing turns
 * out to be a penguin in a sheep's coat. Stages are 2004scape's `sheep` varp (quest_sheep.constant): 1 when started,
 * one more for each ball handed in, so `1 + balls given`, up to 20; the twentieth ball completes it (22).
 *
 * Dialogue: 2009scape's transcription of the 2009 game (rune-js-research, QUESTS-RESEARCH.md §7), the closest record
 * of Fred between the 2006 rework and OSRS's 2020 changes (when he began to hand out shears); recording 1718 (r227)
 * for the lines and chathead moods that survived into OSRS, and the OSRS wiki's transcript for The Thing. 2004scape
 * completes at 22; here completion is the engine's 'complete'.
 */
export const QUEST_ID = 'rs:sheep_shearer';
export const STARTED = 1;
export const BALLS_WANTED = 20;

/** The world map's icons as items for Fred's boxes (Jagex's general_store_icon_dummy, crafting_icon_dummy). */
const GENERAL_STORE_ICON = 'rs:unnamed_5094';
const CRAFTING_ICON = 'rs:unnamed_7670';
/** ~objbox(..., 250, 0, divide(^objbox_height, 2)): drawn at 250, moved down half the box's 32. */
const MAP_ICON_BOX = { scale: 250, y: 16 };

const BALL_OF_WOOL = () => gameId('rs:ball_of_wool');
const WOOL = () => gameId('rs:wool');
const SHEARS = () => [gameId('rs:shears'), gameId('rs:shears:5603')];

/** Balls of wool Fred has had so far at a stage under way. */
export const ballsGiven = (stage: number): number => stage - STARTED;

const ballsCarried = (player: Player): number => player.inventory.findAll(BALL_OF_WOOL()).length;

/** Whether the player has tried to shear the penguin dressed as a sheep, which gives Fred something to hear about. */
const sawTheThing = (player: Player): boolean => player.getQuest(QUEST_ID).metadata.sawTheThing === true;

const somethingToKill: DialogueTree = [
    player => [Emote.GENERIC, `I'm looking for something to kill.`],
    fred => [Emote.ANGRY, `What, on my land? Leave my livestock alone you scoundrel!`],
];

const lost: DialogueTree = [
    player => [Emote.SAD, `I'm lost.`],
    fred => [Emote.WONDERING, `How can you be lost? Just follow the road east and south. You'll end up in Lumbridge fairly quickly.`],
];

const theThingTold = (player: Player): DialogueTree => [
    player => [Emote.SHOCKED, `Fred! Fred! I've seen The Thing!`],
    fred => [Emote.SHOCKED, `You ... you actually saw it?`],
    fred => [Emote.SHOCKED, `Run for the hills! ${player.displayName} grab as many chickens as you can! We have to ...`],
    player => [Emote.ANGRY, `Fred!`],
    fred => [Emote.SHOCKED, `... flee! Oh, woe is me! The shapeshifter is coming! We're all ...`],
    player => [Emote.ANGRY, `FRED!`],
    fred => [Emote.WONDERING, `... doomed. What!`],
    player => [Emote.GENERIC, `It's not a shapeshifter or any other kind of monster!`],
    fred => [Emote.WONDERING, `Well then what is it boy?`],
    player => [Emote.GENERIC, `Well ... it's just two Penguins; Penguins disguised as a sheep.`],
    fred => [Emote.BLANK_STARE, `...`],
    fred => [Emote.SKEPTICAL, `Have you been out in the sun too long?`],
];

const spinning: DialogueTree = [
    options => [
        `I'm something of an expert actually!`,
        [
            player => [Emote.HAPPY, `I'm something of an expert actually!`],
            fred => [Emote.GENERIC, `Well you can stop grinning and get to work then.`],
            fred => [Emote.ANGRY, `I'm not paying you by the hour!`],
        ],
        `I don't know how to spin wool, sorry.`,
        [
            player => [Emote.SAD, `I don't know how to spin wool, sorry.`],
            fred => [Emote.HAPPY, `Don't worry, it's quite simple!`],
            fred => [Emote.GENERIC, `The nearest Spinning Wheel can be found on the first floor of Lumbridge Castle.`],
            fred => [Emote.GENERIC, `To get to Lumbridge Castle just follow the road east.`],
            // Lost City 377's rework (fred_the_farmer.rs2): the map icon's box
            item => [CRAFTING_ICON, `This icon denotes a Spinning Wheel on the world map.`, MAP_ICON_BOX],
            player => [Emote.HAPPY, `Thank you!`],
        ],
    ],
];

/** How to shear, as 2009scape has it: before 2020 Fred's own shears lay on his table, and he gave none. */
const howToShear = (player: Player): DialogueTree =>
    SHEARS().some(shears => player.hasItemInInventory(shears))
        ? [
              fred => [
                  Emote.HAPPY,
                  `Well, you're halfway there already! You have a set of shears in your inventory. Just use those on a Sheep to shear it.`,
              ],
              player => [Emote.WONDERING, `That's all I have to do?`],
              fred => [Emote.GENERIC, `Well once you've collected some wool you'll need to spin it into balls.`],
              fred => [Emote.POMPOUS, `Do you know how to spin wool?`],
              ...spinning,
          ]
        : [
              fred => [Emote.GENERIC, `Well, first things first, you need a pair of shears, there's a pair in the house on the table.`],
              fred => [Emote.GENERIC, `Or you could buy your own pair from the General Store in Lumbridge.`],
              fred => [Emote.GENERIC, `To get to Lumbridge travel east on the road outside.`],
              // Lost City 377's rework (fred_the_farmer.rs2, from 2008 videos): the map icon's box
              item => [GENERAL_STORE_ICON, `General Stores are marked on the map by this symbol.`, MAP_ICON_BOX],
              fred => [Emote.GENERIC, `Once you get some shears use them on the sheep in my field.`],
              player => [Emote.HAPPY, `Sounds easy!`],
              fred => [Emote.LAUGH, `That's what they all say!`],
              fred => [Emote.GENERIC, `Some of the sheep don't like it and will run away from you. Persistence is the key.`],
              fred => [Emote.GENERIC, `Once you've collected some wool you can spin it into balls.`],
              fred => [Emote.POMPOUS, `Do you know how to spin wool?`],
              ...spinning,
          ];

const accept = (player: Player): DialogueTree => [
    // As a video of 2007 has it by Lost City 377 (rMVyZP5Y4xQ), and 2009scape; "Yes, okay." is OSRS's
    player => [Emote.HAPPY, `Yes okay. I can do that.`],
    execute(() => player.setQuestProgress(QUEST_ID, STARTED)),
    fred => [Emote.GENERIC, `Good! Now one more thing, do you actually know how to shear a sheep?`],
    options => [
        `Of course!`,
        [player => [Emote.HAPPY, `Of course!`], fred => [Emote.POMPOUS, `And you know how to spin wool into balls?`], ...spinning],
        `Err. No, I don't know actually.`,
        [player => [Emote.WONDERING, `Err. No, I don't know actually.`], ...howToShear(player)],
    ],
];

const giveItAMiss: DialogueTree = [player => [Emote.GENERIC, `No, I'll give it a miss.`]];

const theThingExplained = (player: Player): DialogueTree => [
    player => [Emote.POMPOUS, `What do you mean, The Thing?`],
    fred => [Emote.SKEPTICAL, `Well now, no one has ever seen The Thing. That's why we call it The Thing, 'cos we don't know what it is.`],
    fred => [
        Emote.WORRIED,
        `Some say it's a black hearted shapeshifter, hungering for the souls of hard working decent folk like me. Others say it's just a sheep.`,
    ],
    fred => [Emote.ANGRY, `Well I don't have all day to stand around and gossip. Are you going to shear my sheep or what!`],
    options => [
        `Yes okay. I can do that.`,
        accept(player),
        `Erm I'm a bit worried about this Thing.`,
        [
            player => [Emote.WORRIED, `Erm I'm a bit worried about this Thing.`],
            // UNVERIFIED (MR-94): his words here are 2009scape's alone. A film would settle it.
            fred => [
                Emote.SKEPTICAL,
                `I'm sure it's nothing to worry about. Just because my last shearer was seen bolting out of the field screaming for his life doesn't mean anything.`,
            ],
            player => [Emote.SKEPTICAL, `I'm not convinced.`],
        ],
    ],
];

const startQuest = (player: Player, npc: Npc): void => {
    dialogue(
        [player, { npc, key: 'fred' }],
        [
            fred => [
                Emote.ANGRY,
                `What are you doing on my land? You're not the one who keeps leaving all my gates open and letting out all my sheep, are you?`,
            ],
            options => [
                `I'm looking for a quest.`,
                [
                    player => [Emote.GENERIC, `I'm looking for a quest.`],
                    fred => [Emote.GENERIC, `You're after a quest, you say? Actually, I could do with a bit of help.`],
                    fred => [
                        Emote.GENERIC,
                        `My sheep are getting mighty woolly. I'd be much obliged if you could shear them. And while you're at it, spin the wool for me too.`,
                    ],
                    fred => [
                        Emote.HAPPY,
                        `Yes, that's it. Bring me 20 balls of wool. And I'm sure I could sort out some sort of payment. Of course, there's the small matter of The Thing.`,
                    ],
                    // 2009scape: an ordinary menu, The Thing asked about or not (no "Start the quest?" box)
                    options => [
                        `Yes okay. I can do that.`,
                        accept(player),
                        `That doesn't sound a very exciting quest.`,
                        [
                            player => [Emote.GENERIC, `That doesn't sound a very exciting quest.`],
                            fred => [
                                Emote.GENERIC,
                                `Well what do you expect if you ask a farmer for a quest? Now are you going to help me or not?`,
                            ],
                            options => [`Yes okay. I can do that.`, accept(player), `No, I'll give it a miss.`, giveItAMiss],
                        ],
                        `What do you mean, The Thing?`,
                        theThingExplained(player),
                    ],
                ],
                `I'm looking for something to kill.`,
                somethingToKill,
                `I'm lost.`,
                lost,
            ],
        ],
    );
};

/** Takes as many balls as are still wanted and still carried, whatever was carried when the talk began, and counts them. */
const takeBalls = (player: Player, stage: number): number => {
    const giving = Math.min(ballsCarried(player), BALLS_WANTED - ballsGiven(stage));
    for (let i = 0; i < giving; i++) {
        player.removeFirstItem(BALL_OF_WOOL());
    }
    return giving;
};

/**
 * The balls handed over, all at once, and what Fred says to the count: the last one pays (also a player who walks off before
 * his last line: he has their wool), anything less leaves him wanting the rest.
 */
const handOver = async (player: Player, npc: Npc, stage: number): Promise<void> => {
    const giving = takeBalls(player, stage);
    const remaining = BALLS_WANTED - ballsGiven(stage) - giving;
    if (giving === 0) {
        // Dropped while he was asked for them
        return;
    }
    if (remaining === 0) {
        // He has their wool from here on, so one who logs out over his last words is paid all the same, before they are saved
        const pay = evenIfTheyLeave(player, () => player.setQuestProgress(QUEST_ID, 'complete'));
        // No box for the last of them (the OSRS wiki's transcript, 2009scape)
        await dialogue(
            [player, { npc, key: 'fred' }],
            [player => [Emote.HAPPY, `That's the last of them.`], fred => [Emote.SAD, `I guess I'd better pay you then.`]],
        );
        pay();
        return;
    }
    player.setQuestProgress(QUEST_ID, stage + giving);
    await dialogue(
        [player, { npc, key: 'fred' }],
        [
            // One is "a ball" on a video of 7 October 2005 (eQEYx8hwA_I, 9:28)
            text => `You give Fred ${giving === 1 ? 'a ball' : `${giving} balls`} of wool.`,
            player => [Emote.GENERIC, `That's all I've got so far.`],
            fred => [Emote.GENERIC, `I need ${remaining} more before I can pay you.`],
            player => [Emote.GENERIC, `Ok I'll work on it.`],
        ],
    );
};

/** Fred asking after the wool (2009scape; 2004scape's fred_progressed opens the same way). `onHanding` hears that he is to have it. */
const shearingTalk = (player: Player, stage: number, onHanding: () => void): DialogueTree => {
    const asked: DialogueTree = [fred => [Emote.GENERIC, `How are you doing getting those balls of wool?`]];
    if (ballsCarried(player) > 0) {
        return [...asked, player => [Emote.HAPPY, `I have some.`], fred => [Emote.GENERIC, `Give 'em here then.`], execute(onHanding)];
    }
    const howMany: DialogueTree = [
        player => [Emote.POMPOUS, `How many more do I need to give you?`],
        fred => [Emote.GENERIC, `You need to collect ${BALLS_WANTED - ballsGiven(stage)} more balls of wool.`],
    ];
    if (player.hasItemInInventory(WOOL())) {
        return [
            ...asked,
            ...howMany,
            player => [Emote.GENERIC, `Well I've got some wool. I've not managed to make it into a ball though.`],
            fred => [
                Emote.GENERIC,
                `Well go find a spinning wheel then. You can find one on the first floor of Lumbridge Castle, just walk east on the road outside my house and you'll find Lumbridge.`,
            ],
        ];
    }
    return [
        ...asked,
        ...howMany,
        player => [Emote.SAD, `I haven't got any at the moment.`],
        fred => [Emote.HAPPY, `Ah well at least you haven't been eaten.`],
    ];
};

const questUnderWay: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = player.getQuest(QUEST_ID).progress as number;
    let handing = false;
    const wool = shearingTalk(player, stage, () => {
        handing = true;
    });

    // Once The Thing has been met, the player has news for Fred: Lost City 377's fred_progressed, whose "I'm back!" is on a
    // video of July 2007 (gJkcYE-6luc)
    const conversation: DialogueTree = sawTheThing(player)
        ? [
              fred => [Emote.ANGRY, `What are you doing on my land?`],
              options => [
                  `I'm back!`,
                  [player => [Emote.HAPPY, `I'm back!`], ...wool],
                  `Fred! Fred! I've seen The Thing!`,
                  theThingTold(player),
              ],
          ]
        : wool;

    await dialogue([player, { npc, key: 'fred' }], conversation);

    if (handing) {
        await handOver(player, npc, stage);
    }
};

/** After the quest Fred is a farmer again (2004scape's fred_post_quest; no later source has this conversation). */
const afterQuest: npcInteractionActionHandler = ({ player, npc }) => {
    dialogue(
        [player, { npc, key: 'fred' }],
        [
            fred => [Emote.ANGRY, `What are you doing on my land?`],
            options => [`I'm looking for something to kill.`, somethingToKill, `I'm lost.`, lost],
        ],
    );
};

/**
 * The Thing: a penguin in a sheep's coat (npc 3579, whose only option is Shear). It always gets away; trying is what
 * lets the player tell Fred about it. As OSRS recorded it (recordings 69, t821 to 830, and 1718, t7256 to 7266, alike to the
 * tick): the shearing animation with shear_once, the next tick The Thing's own the_thing_shear and penguinsheep_escape as it
 * turns to the player, the message two ticks later, which is when the player may move again, and from the tick after that
 * it runs from them, for five ticks. Without shears nothing happens, as with a sheep.
 */
const THE_THING_SHEAR = 3570;
const SHEAR_ONCE_SOUND = 'rs:sound/shear_once';
const ESCAPE_SOUND = 'rs:sound/penguinsheep_escape';
/** From its squeak to the message, and how long it runs. */
const SQUIRMS_FOR = 2;
const RUNS_FOR = 5;

/** The latest shearing of each: one sheared again while it runs, runs from the new shearer for the whole time. */
const shearings = new WeakMap<Npc, object>();

const shearTheThing = async (player: Player, npc: Npc): Promise<void> => {
    if (!SHEARS().some(shears => player.hasItemInInventory(shears))) {
        // UNVERIFIED (CQ-16): the game's usual answer; Lost City's line for this is from 2025.
        player.sendMessage(`Nothing interesting happens.`);
        return;
    }
    const shearing = {};
    shearings.set(npc, shearing);
    const isLatest = (): boolean => npc.exists && shearings.get(npc) === shearing;
    player.getQuest(QUEST_ID).metadata.sawTheThing = true;
    callOffRetreat(npc);
    npc.haltRandomMovement();
    npc.walkingQueue.clear();
    player.playAnimation(animationIds.shearSheep);
    player.playSound(SHEAR_ONCE_SOUND);
    player.delayManager.scriptDelay(SQUIRMS_FOR).catch(() => undefined);

    // On the world's clock: it gets away whether or not its shearer is still there
    await schedule(1);
    if (isLatest()) {
        npc.face(player, false, false, false);
        npc.playAnimation(THE_THING_SHEAR);
        player.playSound(ESCAPE_SOUND);
    }
    await schedule(SQUIRMS_FOR);
    if (activeWorld.playerOnline(player)) {
        player.sendMessage(`The... whatever it is... manages to get away from you!`);
    }
    await schedule(1);
    if (!isLatest()) {
        return;
    }
    void retreat(npc, player);
    await schedule(RUNS_FOR);
    if (isLatest()) {
        shearings.delete(npc);
        callOffRetreat(npc);
        npc.clearFaceActor();
        npc.resumeWandering();
    }
};

const shearOption: npcInteractionActionHandler = ({ player, npc }) => shearTheThing(player, npc);
const shearsOnTheThing: itemOnNpcActionHandler = ({ player, npc }) => shearTheThing(player, npc);

const journal: QuestJournalHandler = SHEEP_SHEARER_JOURNAL;

export default {
    pluginId: 'rs:sheep_shearer_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 38,
            name: 'Sheep Shearer',
            points: 1,
            journalHandler: journal,
            onComplete: {
                // Lost City 377's rework: the shears at 250
                questCompleteWidget: {
                    rewardText: ['150 Crafting XP', '60 coins'],
                    itemId: gameId('rs:shears'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_3',
                },
                // 2004scape's sheep_complete: 60 coins and 150 Crafting experience
                giveRewards: (player: Player): void => {
                    giveOrDrop(player, { itemId: gameId('rs:coins'), amount: 60 });
                    player.skills.crafting.addExp(150);
                },
            },
        }),
    ],
    hooks: [
        {
            type: 'npc_interaction',
            questRequirement: { questId: QUEST_ID, stage: 0 },
            npcs: 'rs:fred_the_farmer',
            options: 'talk-to',
            walkTo: true,
            handler: ({ player, npc }) => startQuest(player, npc),
        },
        {
            type: 'npc_interaction',
            questRequirement: { questId: QUEST_ID, stages: Array.from({ length: BALLS_WANTED }, (_, i) => STARTED + i) },
            npcs: 'rs:fred_the_farmer',
            options: 'talk-to',
            walkTo: true,
            handler: questUnderWay,
        },
        {
            type: 'npc_interaction',
            questRequirement: { questId: QUEST_ID, stage: 'complete' },
            npcs: 'rs:fred_the_farmer',
            options: 'talk-to',
            walkTo: true,
            handler: afterQuest,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:spy_penguin_sheep',
            options: 'shear',
            walkTo: true,
            handler: shearOption,
        },
        {
            type: 'item_on_npc',
            npcs: 'rs:spy_penguin_sheep',
            itemIds: ['rs:shears', 'rs:shears:5603'],
            walkTo: true,
            handler: shearsOnTheThing,
        },
    ],
};
