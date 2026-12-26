import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { FORTRESS_DOOR, FORTRESS_DOOR_LEAF, THE_MEETING, knightsAttack } from './fortress';
import { FORTRESS_GUARD, QUEST_ID, Stage, npcsNear, wearsDisguise } from './stages';

/**
 * The fortress guards as the 2006 rework has them: the OSRS wiki's transcript of the quest for the lines, with
 * 2009scape's FortressGuardDialogue for the player's "How can you tell?" and the moods; 2004scape's fortress_guard.rs2
 * and quest_blackknight.rs2 for the two doors they keep, the guards' entrance (bkfortressdoor1, 2337) that lets in only
 * a player in their uniform, and the door to the Black Knights' meeting (bkfortressdoor2, 2338) that a guard warns the
 * player off.
 */

/** 2004scape looks for a guard within 5 of 0_47_54_8_56, just outside the entrance. */
const ENTRANCE_WATCHED_FROM = new Position(3016, 3512, 0);
const ENTRANCE_WATCH = 5;
/** And for one within 10 of the player at the meeting's door. */
const MEETING_DOOR_WATCH = 10;

/** "Yes, but I work here!", from the door's menu or as the player's answer to "Get lost.". */
const notAGuard: DialogueTree = [
    player => [Mood.angry, `Yes, but I work here!`],
    guard => [Mood.neutral, `Well, this is the guards' entrance. I might be new here but I can tell you're not a guard.`],
    player => [Mood.quiz, `How can you tell?`],
    guard => [Mood.angry, `You're not even wearing proper guards uniform!`],
    options => [
        `Oh pleeeaaase let me in!`,
        [player => [Mood.sad, `Oh pleeeaaase let me in!`], guard => [Mood.angry, `Go away. You're getting annoying.`]],
        `So what is this uniform?`,
        [
            player => [Mood.quiz, `So what is this uniform?`],
            guard => [Mood.neutral, `Well you can see me wearing it. It's an iron chainbody and a medium bronze helm.`],
            player => [Mood.neutral, `Hmmm... I wonder if I can make that or get some in the local towns....`],
            guard => [Mood.quiz, `What was that you muttered?`],
            player => [Mood.happy, `Oh, nothing important!`],
        ],
    ],
];

export const talkToFortressGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    const tree: DialogueTree = wearsDisguise(player)
        ? [guard => [Mood.angry, `Hey! Get back on duty!`], player => [Mood.shifty, `Uh...`]]
        : [guard => [Mood.angry, `Get lost. This is private property.`], ...notAGuard];
    await dialogue([player, { npc, key: 'guard' }], tree);
};

/** The guard at the entrance to a player out of uniform, whose journal then says they need a disguise. */
const turnedAway = (player: Player, guard: Npc): Promise<boolean> => {
    // UNVERIFIED (CQ-30): from which box on. A video of 1 August 2007 (1Z7QAs_ydIY, 4:21 to 4:27) has the line right
    // after a talk with the guard here, its chatbox outside the picture. One that shows the chatbox would settle it.
    const quest = player.getQuest(QUEST_ID);
    if (quest.progress === Stage.started) {
        quest.metadata.turnedAway = true;
    }
    return dialogue(
        [player, { npc: guard, key: 'guard' }],
        [
            guard => [Mood.angry, `Hey! You can't come in here! This is a high security military installation!`],
            options => [
                `Yes, but I work here!`,
                notAGuard,
                `Oh, sorry.`,
                [player => [Mood.sad, `Oh, sorry.`], guard => [Mood.angry, `Don't let it happen again.`]],
                `So who does it belong to?`,
                [
                    player => [Mood.quiz, `So who does it belong to?`],
                    guard => [Mood.neutral, `This fortress belongs to the order of Black Knights known as the Kinshra.`],
                    player => [Mood.neutral, `Oh. Okay, thanks.`],
                ],
            ],
        ],
    );
};

/**
 * The guards' entrance. It stands on the outer tile and closes its north edge: from outside, only a player in the
 * uniform goes in, and anyone else is turned away by a guard near it (or, with none near, simply not let in). Anyone
 * inside walks out. Its sound as the player steps up to it, and open for two ticks: OSRS recording 1698, t3951 to 3955.
 */
export const openEntrance: objectInteractionActionHandler = async ({ player, object }) => {
    const outside = onDoorAxis(player, object);
    if (outside && !wearsDisguise(player)) {
        const [guard] = npcsNear(player, FORTRESS_GUARD, ENTRANCE_WATCHED_FROM, ENTRANCE_WATCH);
        if (guard) {
            await turnedAway(player, guard);
        }
        return;
    }
    await walkThroughDoor(player, object, FORTRESS_DOOR_LEAF, outside, FORTRESS_DOOR);
};

/**
 * The door of the Black Knights' meeting. It stands in the meeting's room and closes its west edge: a player going in
 * is warned by a guard near them, and the knights set on one who goes in anyway; with no guard near, the door stays
 * shut, as 2004scape has it. Anyone inside walks out.
 */
export const openMeetingDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (onDoorAxis(player, object)) {
        await walkThroughDoor(player, object, FORTRESS_DOOR_LEAF, true, FORTRESS_DOOR);
        return;
    }
    const [guard] = npcsNear(player, FORTRESS_GUARD, player.position, MEETING_DOOR_WATCH);
    if (!guard) {
        return;
    }
    let goingIn = false;
    await dialogue(
        [player, { npc: guard, key: 'guard' }],
        [
            guard => [
                Mood.neutral,
                // 6RNx7Sbut8A 4:55 and cbJE-AjhON4 5:23, both 28 February 2007; a full stop by 2013 (RVpmQL_ZljY, 6:44)
                `I wouldn't go in there if I were you. Those Black Knights are in an important meeting; They said they'd kill anyone who went in there!`,
            ],
            options => [
                // 6RNx7Sbut8A (28 February 2007) 4:56; "Okay" only by 23 November 2007 (vNPISjaWfvQ, 2:05)
                `Ok, I won't.`,
                [player => [Mood.neutral, `Ok, I won't.`], guard => [Mood.neutral, `Wise move.`]],
                `I don't care. I'm going in anyway.`,
                [player => [Mood.neutral, `I don't care. I'm going in anyway.`], execute(() => (goingIn = true))],
            ],
        ],
    );
    if (goingIn) {
        await walkThroughDoor(player, object, FORTRESS_DOOR_LEAF, false, FORTRESS_DOOR);
        knightsAttack(player, THE_MEETING, THE_MEETING);
    }
};
