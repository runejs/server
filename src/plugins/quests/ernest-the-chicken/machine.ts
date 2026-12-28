import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { projectileLockOn } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { COINS, ERNEST, PARTS, QUEST_ID, ROOM_CHICKEN, Stage, stageOf } from './stages';

/**
 * Oddenstein's machine turns Ernest back, in the open world and with the player's own view, as two videos of 2007 have it
 * (tP_L0NX8G7E, 13 July, 6:59, and eKa4xwh0sr8, 24 November, 4:24, whose chatbox gives the ticks): the parts given, two
 * ticks on he starts the machine, two on it hums and shakes, three on the stun spell bursts from it and flies at the
 * chicken wherever that is, and two on Ernest stands there and speaks, the parts gone.
 */
const STARTS = 2;
const HUMS = 2;
const FIRES = 3;
const TURNS = 2;
/**
 * Ernest's coins are told of, and the scroll opens these ticks later, the room in view meanwhile: two pictures of it on both videos.
 *
 * Two is the one number that both videos allow, each timed by its own nine recorded ticks before (quest-sequences.md, EC-1).
 *
 * UNVERIFIED (CQ-92): that the coins themselves come with the scroll, Lost City 377's and 2009scape's. The pack in view would settle it.
 */
const COINS_TO_SCROLL = 2;
const HANDS_COINS = 'Ernest hands you 300 coins.';

/** The arm of his strange machine (11550), where the stars burst on the video, and where he works it (2009scape's tile). */
const MACHINE = new Position(3111, 3366, 2);
const AT_THE_MACHINE = new Position(3111, 3367, 2);
const WORKING_THE_MACHINE = 832;
/** Where the room's chicken is spawned. */
const CHICKENS_PLACE = new Position(3110, 3366, 2);

/**
 * Jagex's stun_casting, stun_travel and stunned, told by their white and yellow stars. The bolt's heights and cycles and the two sounds are a
 * recording's (OSRS, revision 240), as the TSPS project wrote them down (ErnestTheChicken.Quest.js at d9d9433); the video has its cycles so too.
 */
const STUN_CASTING = 173;
const STUN_TRAVEL = 174;
const STUNNED = 80;
const BOLT_LEAVES = 15;
const BOLT_LANDS = 45;
const BOLT_FROM = 3;
const BOLT_TO = 0;
const BOLT_SLOPE = 0;
const STUNNED_HEIGHT = 45;
/** The machine's rumble (Jagex's swan_rumble) and the stun's. */
const RUMBLE = 1790;
const STUN_ALL = 187;
/** Jagex's chicken_into_human. */
const CHICKEN_INTO_HUMAN = 1564;

/** How far a chicken is looked for, and how long Ernest stays: Lost City 377's change_ernest. */
const CHICKEN_WITHIN = 8;
const ERNEST_STAYS = 100;
const ERNEST_STROLLS = 5;

const roomChicken = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(ROOM_CHICKEN, player.instance.instanceId)
        .find(npc => npc.exists && npc.position.level === MACHINE.level && npc.position.distanceBetween(player.position) <= CHICKEN_WITHIN);

/** The stun flies at the chicken, for this player alone, and stuns it: the stars go with it as Ernest takes its place. */
const fire = (player: Player, chicken: Npc): void => {
    player.outgoingPackets.sendStationaryGraphic(MACHINE, STUN_CASTING);
    player.outgoingPackets.sendProjectile(
        MACHINE,
        chicken.position.x - MACHINE.x,
        chicken.position.y - MACHINE.y,
        STUN_TRAVEL,
        BOLT_FROM,
        BOLT_TO,
        BOLT_LANDS,
        projectileLockOn(chicken),
        BOLT_LEAVES,
        BOLT_SLOPE,
    );
    chicken.playGraphics({ id: STUNNED, height: STUNNED_HEIGHT, delay: BOLT_LANDS });
};

/** Ernest where the chicken was, seen by this player alone: to others the chicken is one still, or long gone. */
const ernestStandsAt = async (player: Player, at: Position): Promise<Npc> => {
    const ernest = await activeWorld.spawnNpc(ERNEST, at, 'SOUTH', ERNEST_STROLLS, player.personalInstance, { respawn: false });
    void schedule(ERNEST_STAYS).then(() => ernest.exists && ernest.despawn());
    return ernest;
};

/** Whether Ernest is himself again, but the quest's end has not come. */
const isRestored = (player: Player): boolean =>
    stageOf(player) === Stage.spokenToOddenstein && player.getQuest(QUEST_ID).metadata.ernestRestored === true;

/** For a player who left while Ernest thanked them, or before the scroll: the end, as they are back. */
export const finishIfRestored = (player: Player): void => {
    if (isRestored(player)) {
        player.sendMessage(HANDS_COINS);
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

/** Ticks from the one the script runs in, or from the next when a clicked line started it (p_delay's one more). */
const ticks = (player: Player, count: number): Promise<void> => player.delayManager.scriptDelay(count - 1);

const allParts = (player: Player): boolean => PARTS.every(part => player.inventory.has(part));

/** The parts handed over: the player keeps them, and can hand them over again, until Ernest is himself. */
export const startTheMachine = async (player: Player, oddenstein: Npc): Promise<void> => {
    player.sendMessage('You give a rubber tube, a pressure gauge,');
    player.sendMessage('and a can of oil to the professor.');
    // He stays where he is if a door keeps him from it, as on the November video
    oddenstein.walkTo(AT_THE_MACHINE);
    try {
        await ticks(player, STARTS);
        player.sendMessage('Oddenstein starts up the machine.');
        await ticks(player, HUMS);
        if (oddenstein.exists && oddenstein.position.withinInteractionDistance(MACHINE, 1)) {
            oddenstein.face(MACHINE);
            oddenstein.playAnimation(WORKING_THE_MACHINE);
        }
        player.sendMessage('The machine hums and shakes.');
        player.playSound(RUMBLE);
        await ticks(player, FIRES);
        player.playSound(STUN_ALL);
        const chicken = roomChicken(player);
        if (chicken) {
            fire(player, chicken);
        }
        await ticks(player, TURNS);
    } catch {
        // Logged out meanwhile
        return;
    }
    if (stageOf(player) !== Stage.spokenToOddenstein || !allParts(player)) {
        return;
    }
    const at = roomChicken(player)?.position.copy() ?? CHICKENS_PLACE;
    PARTS.forEach(part => player.removeFirstItem(part));
    player.getQuest(QUEST_ID).metadata.ernestRestored = true;
    // Takes the chicken from the player's sight
    player.sendQuestVarps(QUEST_ID);
    player.playSound(CHICKEN_INTO_HUMAN);
    const ernest = await ernestStandsAt(player, at);
    ernest.face(player.position);
    const male = player.appearance.gender === 0;
    await dialogue(
        [player, { npc: ernest, key: 'ernest' }],
        [
            ernest => [
                Mood.happy,
                `Thank you ${male ? 'sir' : `m'lady`}. It was dreadfully irritating being a chicken. How can I ever thank you?`,
            ],
            player => [Mood.shifty, `Well a cash reward is always nice...`],
            ernest => [Mood.neutral, `Of course, of course.`],
        ],
    );
    if (!isRestored(player)) {
        return;
    }
    player.sendMessage(HANDS_COINS);
    try {
        await ticks(player, COINS_TO_SCROLL);
    } catch {
        // Logged out meanwhile: finishIfRestored has the end for them
        return;
    }
    if (isRestored(player)) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

/** 2004scape's haunted_quest_complete and 2009scape's finish. */
export const ernestRewards = (player: Player): void => {
    giveOrDrop(player, { itemId: gameId(COINS), amount: 300 });
};
