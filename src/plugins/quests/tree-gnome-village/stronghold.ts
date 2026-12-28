import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { makesRoomAt } from '@plugins/quests/makes-room';
import { nearestTo } from '@plugins/quests/the-grand-tree/people';
import { waitsThere } from '@plugins/quests/waits-there';
import { Glide, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { COMMANDER, ORB, Stage, goesFrom, owns, stageOf } from './stages';

/**
 * Khazard's stronghold: its door, which opens from within, the wall the ballista broke, two commanders and the chest upstairs: quest_tree.rs2.
 * What the first of them says is in 2009scape as well; Old School has other words since. UNVERIFIED (CQ-120).
 */
export const DOOR = 2184;
export const WALL = 2185;
export const CHEST = { shut: 2183, open: 2182 } as const;
const LEAF = 1532;
/** UNVERIFIED (CQ-120): Lost City's own note of what it should be; it plays an ordinary door. */
const DOOR_SOUND = 'rs:sound/bigdoor_open';

export const opensDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.position.y > object.y) {
        await walkThroughDoor(player, object, LEAF, false, { sound: DOOR_SOUND });
        return;
    }
    if (stageOf(player) >= Stage.seeksTrackers) {
        await dialogue([player], [text => `The door seems to be locked from the inside.\nI'll need to find another way to get in.`]);
        return;
    }
    player.sendMessage('The door is locked from the inside.');
};

const OUTSIDE = new Position(2509, 3252, 0);
const WITHIN = new Position(2509, 3254, 0);
/** human_walk_crumbledwall. */
const OVER_THE_WALL = 839;
const [SETS_OFF, LANDS] = [30, 100];
/** UNVERIFIED (CQ-120): as over sixty recorded steps over other crumbled walls; nobody has recorded this one, and Lost City has it silent. */
const OVER_SOUND = { id: 'rs:sound/climb_wall', delay: 40 } as const;
const HEARS_THEM_WITHIN = { below: 4, above: 5 } as const;

/** He speaks to whoever comes in for the first time, and goes for them. */
const isCaught = async (player: Player): Promise<void> => {
    const commander = nearestTo(player.position, player, COMMANDER, HEARS_THEM_WITHIN.below);
    if (!commander || !(await waitsThere(player, 1))) {
        return;
    }
    commander.say('What? How did you manage to get in here.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.overhead(`I've come for the orb.`);
    if (!(await waitsThere(player, 2)) || !commander.exists) {
        return;
    }
    commander.say(`I'll never let you take it.`);
    turnOn(commander, player);
};

export const climbsWall = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.position.y > object.y) {
        player.sendMessage(`You can't get over the wall from this side.`);
        return;
    }
    if (stageOf(player) < Stage.firedBallista) {
        player.sendMessage('The wall is damaged, but not enough to climb.');
        return;
    }
    const goesOn = await dialogue(
        [player],
        [text => `The wall has been reduced to rubble.\nIt should be possible to climb over the remains.`],
    );
    if (!goesOn) {
        return;
    }
    let isOver = false;
    await onObstacle(player, async () => {
        if (!(await walkUpTo(player, OUTSIDE))) {
            return;
        }
        await makesRoomAt(WITHIN, player);
        player.playAnimation(OVER_THE_WALL);
        player.playSound(OVER_SOUND.id, 1, OVER_SOUND.delay);
        player.exactMove(WITHIN.copy(), LANDS, Glide.NORTH, false, SETS_OFF);
        await pDelay(3);
        isOver = true;
    });
    if (isOver && stageOf(player) === Stage.firedBallista) {
        await isCaught(player);
    }
};

const LID = { opens: 536, shuts: 535, creaks: 'rs:sound/chest_open', falls: 'rs:sound/chest_close', staysOpen: standsFor(300) } as const;

const shoutsAt = (player: Player, says: string): void => {
    const commander: Npc | undefined = nearestTo(player.position, player, COMMANDER, HEARS_THEM_WITHIN.above);
    if (commander) {
        commander.say(says);
        turnOn(commander, player);
    }
};

export const opensChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You open the chest.');
    player.playAnimation(LID.opens);
    player.playSound(LID.creaks);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    void showStage(player.instance, object, CHEST.open, LID.staysOpen);
    shoutsAt(player, 'Oi! You! Get out of there.');
};

export const shutsChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(LID.shuts);
    player.playSound(LID.falls);
    if (await waitsThere(player, 0)) {
        void showStage(player.instance, object, CHEST.shut, LID.staysOpen);
    }
};

export const searchesChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage < Stage.firedBallista || stage > Stage.foundOrb || owns(player, ORB)) {
        player.sendMessage('You search the chest, but find nothing.');
        return;
    }
    goesFrom(player, Stage.firedBallista, Stage.foundOrb);
    giveOrDrop(player, { itemId: gameId(ORB), amount: 1 });
    shoutsAt(player, 'Oi! You! Hands off the property of General Khazard.');
    await dialogue([player], [text => `You search the chest. Inside you find the gnomes' stolen orb of protection.`]);
};
