import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import * as course from '../../../../data/config/agility/gnome-stronghold.json';
import { Glide, LOG_BALANCE, Sound, climb, courseObstacle, forceWalk, glide, onObstacle, pDelay, walkOverTo } from './obstacles';

/**
 * The Gnome Stronghold agility course, after 2004Scape's gnome_course.rs2 obstacle by obstacle, each starting the
 * tick the player arrives (research/ARRIVE-TIMING.md: agility obstacles answer at +0, not after an arrive delay).
 * The gnome trainers nearby shout at the player as they go.
 */

const COURSE = 'gnome_stronghold';
const TRAINER = 'rs:gnome_trainer';
/** Where a player lands climbing down from the top platform (2004Scape's 0_38_53_55_28). */
const BRANCH_LANDING = new Position(2487, 3420, 0);
/** The pipes' near and far mouths' rows (the 2006 map's objects). */
const NEAR_PIPE_Y = 3431;
const FAR_PIPE_Y = 3435;
const PIPE_SQUEEZE = 749;

/** A pipe one player at a time squeezes through: busy until the world's tick in the map, per instance. */
const busyUntil = new Map<string, number>();
const inUse = (player: Player, what: string, ticks: number): boolean => {
    const key = `${player.instance.instanceId}:${what}`;
    const now = activeWorld.currentTick;
    if ((busyUntil.get(key) ?? -1) >= now) {
        return true;
    }
    busyUntil.set(key, now + ticks);
    return false;
};

const obstacle = (index: number) => course.obstacles[index];

/** The obstacle counts towards the lap (1-based, in course order). */
const done = (player: Player, index: number): void => courseObstacle(player, COURSE, index + 1, course.obstacles.length, course.lapBonus);

/** 2004Scape's `~gnome_trainer_say`: the nearest gnome trainer within five tiles shouts the line. */
const trainerSays = (player: Player, line: string): void => {
    const trainer = activeWorld.npcList.find(
        (npc): npc is Npc =>
            !!npc &&
            npc.key === TRAINER &&
            npc.instanceId === player.instance.instanceId &&
            npc.position.level === player.position.level &&
            npc.position.withinInteractionDistance(player.position, 5),
    );
    trainer?.say(line);
};

const logBalance = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        trainerSays(player, 'Okay get over that log, quick quick!');
        player.sendMessage('You walk carefully across the slippery log...');
        player.playSound(Sound.LOG_BALANCE, 4);
        await forceWalk(player, 0, -7, LOG_BALANCE, obstacle(0).xp);
        player.sendMessage('...You make it safely to the other side.');
        done(player, 0);
    });

const netUp = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y <= position.y) {
        player.sendMessage('You can not do that from here.');
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You climb the netting...');
        trainerSays(player, 'Move it, move it, move it!');
        const { x, y, level } = player.position;
        await climb(player, obstacle(1).xp, new Position(x, y - 2, level + 1));
        done(player, 1);
    });
};

const branchUp = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.sendMessage('You climb the tree...');
        trainerSays(player, "That's it - straight up");
        await climb(player, obstacle(2).xp, new Position(position.x, position.y - 2, position.level + 1));
        player.sendMessage('...To the platform above.');
        done(player, 2);
    });

const rope = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.sendMessage('You carefully cross the tightrope.');
        trainerSays(player, 'Come on scaredy cat, get across that rope!');
        player.playSound(Sound.TIGHTROPE, 5);
        await forceWalk(player, 6, 0, LOG_BALANCE, obstacle(3).xp);
        done(player, 3);
    });

const branchDown = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.sendMessage('You climb down the tree...');
        await climb(player, obstacle(4).xp, BRANCH_LANDING);
        player.sendMessage('You land on the ground.');
        done(player, 4);
    });

const netOver = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y >= position.y) {
        player.sendMessage('You can not do that from here.');
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You climb the netting...');
        trainerSays(player, 'My Granny can move faster than you.');
        const { x, y, level } = player.position;
        await climb(player, obstacle(5).xp, new Position(x, y + 2, level));
        done(player, 5);
    });
};

/**
 * The obstacle pipes: the 2006 map's two straight pipes, each a pair (154 at x 2484, 4058 at x 2487) with their mouths
 * at y 3431 and 3435, entered from the south. No Gnome lap is in OSRS's recordings; the squeeze is OSRS's
 * recorded one at the Barbarian pipe (human_doublepipesqueeze over client cycles 30 to 126, the XP four ticks on),
 * and a pair is passed as 2004Scape's Wilderness pipes are: through the near pipe, out at the far one's mouth, through.
 * A video of 11 May 2007 (youtube 0jAnTkXcv9k, 1:06) shows it: straight through the same pipe, about nine ticks from mouth
 * to mouth, no line in the chat, and a second player waiting at the mouth all the while.
 */
/** Ticks from one mouth to the other, in which the pipe is taken. */
const PIPE_TICKS = 9;
const pipe = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y > position.y) {
        player.sendMessage("You can't enter the pipe from this side.");
        return;
    }
    return onObstacle(player, async () => {
        const mouth = new Position(position.x, NEAR_PIPE_Y - 1, position.level);
        await pDelay(0);
        await walkOverTo(player, mouth);
        // Free again on the tick the player before is out
        if (inUse(player, `pipe ${position.x}`, PIPE_TICKS - 1)) {
            // UNVERIFIED (NS-5): the line is Lost City 289's for its other pipes. A 2005-07 video of a second player clicking a taken
            // pipe would settle it.
            player.sendMessage('The pipe is being used');
            return;
        }
        await glide(player, PIPE_SQUEEZE, 30, new Position(mouth.x, mouth.y + 3, mouth.level), 30, 126, Glide.NORTH, 3);
        player.playSound(Sound.SQUEEZE_IN);
        player.teleport(new Position(mouth.x, FAR_PIPE_Y - 1, mouth.level));
        await pDelay(0);
        await glide(player, PIPE_SQUEEZE, 30, new Position(mouth.x, FAR_PIPE_Y + 2, mouth.level), 30, 126, Glide.NORTH, 3);
        player.playSound(Sound.SQUEEZE_IN);
        player.skills.addExp('agility', obstacle(6).xp);
        done(player, 6);
    });
};

const hook = (index: number, options: string | string[], handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: obstacle(index).objects,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_gnome_stronghold',
    hooks: [
        hook(0, 'walk-across', logBalance),
        hook(1, 'climb-over', netUp),
        hook(2, 'climb', branchUp),
        hook(3, 'walk-on', rope),
        hook(4, 'climb-down', branchDown),
        hook(5, 'climb-over', netOver),
        hook(6, 'squeeze-through', pipe),
    ],
};
