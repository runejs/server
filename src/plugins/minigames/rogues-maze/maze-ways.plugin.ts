import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { stepThrough, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { CLIMB, Glide, LOG_BALANCE, Sound, glide, onObstacle, pDelay, walkOver } from '@plugins/skills/agility/obstacles';
import { directionOf, walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import type { LandscapeObject } from '@runejs/filestore';
import { FACES, TRAPS, trapsAt } from './maze-map';
import { JEWEL, endRun, putOut, runOf, spend } from './maze-run';
import { Seq, catchOut, searchTrap, tooTired } from './maze-traps';

/**
 * What one clicks on to get about in the Rogues' Den's maze, by the 435's own objects: the traps to be searched, the contortion bars,
 * the holds over the pits, passageways, grills, the locked doors, the ways up to the viewing gallery, and the safes in the middle.
 * The costs are Jagex's (Knowledge Base, article 1985); the times are off the film of a run (-HJRUMNkQnk, 22 May 2007): three ticks
 * for the bars, two for each hold.
 */
const BARS = 7251;
const HOLDS = 7240;
const LOG = 7239;
const PASSAGEWAY = 7219;
const GRILL = 7255;
const OPEN_GRILL = 7254;
const LOCKED_DOOR = 7246;
const UNLOCKED_DOOR = 7247;
const GALLERY_DOOR = 7222;
const OPEN_GALLERY_DOOR = 7223;
const UP_TO_GALLERY = 7220;
const DOWN_FROM_GALLERY = 7221;
const SAFE = 7237;
const OPEN_SAFE = 7238;

const Moves = { CONTORT: 2240, PICK_LOCK: 3692, GRILL_LIFTS: 2216 };
const HAND_OVER_HAND = { first: 1117, middle: 1118, last: 1120, fall: 1119 };
const THE_OTHER_WAY = { first: 1121, middle: 1122, last: 1124, fall: 1123 };
// UNVERIFIED (MT-64), heard in no recording and on no film: handholds_grab_to_second, handholds_off by Lost City 377 alone;
// rogue_safe_open, rogue_squeeze by Jagex's name for the sound alone.
const HandSound = { GRAB: 'rs:sound/handholds_grab_to_second', LOOP: 'rs:sound/handholds_loop', OFF: 'rs:sound/handholds_off' };

const COST = { bars: 5, log: 4, hold: 1, lock: 10 };
const LOCK_LEVEL = 80;

/** Whether the player stands on the tile that a door or a grill is on the edge of, rather than beyond it. */
const isOnItsTile = (player: Player, { x, y }: LandscapeObject): boolean => player.position.x === x && player.position.y === y;
const beyond = ({ x, y, level, orientation }: LandscapeObject, tiles: number): Position => {
    const [dx, dy] = FACES[orientation & 3];
    return new Position(x + tiles * dx, y + tiles * dy, level);
};

const search = ({ player, object }: ObjectInteractionAction): Promise<void> | undefined => {
    const { x, y, level } = object;
    // The tile that sets it off is its own or one of those beside it
    const tiles = [[0, 0], ...FACES].map(([dx, dy]) => new Position(x + dx, y + dy, level));
    const trap = tiles
        .flatMap(trapsAt)
        .find(trap => trap.object.objectId === object.objectId && trap.object.x === x && trap.object.y === y);
    return trap && searchTrap(player, trap);
};

/** The log over the first pit, arms out, from its one end to the other. */
const LOG_ENDS = { south: 5030, north: 5035 };
const log = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { south, north } = LOG_ENDS;
    const to = player.position.y < object.y ? north : south;
    if (!spend(player, 'agility', COST.log)) {
        await tooTired(player);
        return;
    }
    await onObstacle(player, async () => {
        player.overrideStance(LOG_BALANCE);
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, 0, to - player.position.y);
        player.overrideStance(null);
    });
};

const bars = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { x, y } = player.position;
    const alongX = object.orientation % 2 === 1;
    const [dx, dy] = alongX ? [Math.sign(object.x - x), 0] : [0, Math.sign(object.y - y)];
    if (!spend(player, 'agility', COST.bars)) {
        await tooTired(player);
        return;
    }
    await onObstacle(player, async () => {
        player.playSound('rs:sound/rogue_squeeze');
        player.playAnimation(Moves.CONTORT);
        player.exactMove(new Position(x + 2 * dx, y + 2 * dy, player.position.level), 90, directionOf(dx, dy));
        await pDelay(2);
    });
};

/** The two rows of holds over a pit, by where the first and the last hang. Each row is on a wall of its own. */
const HOLDS_RUN = [
    { first: 2989, last: 2993, rows: [5004, 5005] },
    { first: 2983, last: 2990, rows: [5087, 5090] },
];
const HOLDS_REACH = 10;

const holds = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const run = HOLDS_RUN.find(({ rows }) => rows.includes(object.y))!;
    const { y, level } = object;
    const east = player.position.x < run.first;
    const step = east ? 1 : -1;
    if (!(await walkUpTo(player, new Position(east ? run.first - 1 : run.last + 1, y, level)))) {
        return;
    }
    const facesSouth = object.orientation === 3;
    const seqs = facesSouth === east ? THE_OTHER_WAY : HAND_OVER_HAND;
    const direction = facesSouth ? Glide.SOUTH : Glide.NORTH;
    const next = () => new Position(player.position.x + step, y, level);
    let slipped = false;
    await onObstacle(player, async () => {
        player.playSound(HandSound.GRAB);
        await glide(player, seqs.first, 0, next(), 46, 60, direction, 1);
        for (let hold = run.first; hold < run.last; hold++) {
            slipped = !spend(player, 'agility', COST.hold);
            if (slipped) {
                return;
            }
            player.playSound(HandSound.LOOP, 1, 5);
            await glide(player, seqs.middle, 0, next(), 26, 44, direction, 1);
        }
        player.playSound(HandSound.OFF);
        await glide(player, seqs.last, 0, next(), 26, 44, direction, 1);
    });
    if (slipped) {
        await tooTired(player, seqs.fall);
    }
};

/** A passageway's two mouths are two tiles apart, back to back: in at one, and out before the other. */
const passageway = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    await player.delayManager.scriptDelay(0);
    player.teleport(beyond(object, -3));
};

/** "Grills allow the player to progress forward in the maze, but block the ability to go backwards" (the OSRS wiki). */
const grill = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!isOnItsTile(player, object)) {
        player.playSound('rs:sound/locked');
        return;
    }
    player.playSound('rs:sound/gate_open');
    void player.instance.replaceGameObject(OPEN_GRILL, object, 2);
    stepThrough(player, beyond(object, 1));
};

/**
 * UNVERIFIED (CW-92): what one below 80 is told, and that it is their own level that counts, not what is left of it. On film a lock is
 * picked without a word (-HJRUMNkQnk, 1:40, of one with 82). A film or a recording of one refused would settle it.
 */
const pickLock = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.skills.thieving.levelForExp < LOCK_LEVEL) {
        player.sendMessage(`You need a Thieving level of at least ${LOCK_LEVEL} to pick this lock.`);
        return;
    }
    if (!spend(player, 'thieving', COST.lock)) {
        await tooTired(player, Seq.SPIKED, 'Thieving');
        return;
    }
    await onObstacle(player, async () => {
        player.playAnimation(Moves.PICK_LOCK);
        player.playSound('rs:sound/pick');
        // On the player's own turn, not between two ticks: there no step can be taken, and they would jump through the door
        await player.delayManager.scriptDelay(2);
        await walkThroughDoor(player, object, UNLOCKED_DOOR, isOnItsTile(player, object));
    });
};

/**
 * "In many areas, there are doors to the 'viewing area'. If you enter this, you will forfeit your progress in the maze" (Jagex, 1985).
 *
 * UNVERIFIED (CW-93): where the ladders lead back down, for which there is no source. Down where one came from, nothing would keep
 * whoever has seen the way from above from going on by the next door, so here they lead out to Brian. A film would settle it.
 */
const galleryDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (isOnItsTile(player, object)) {
        player.playSound('rs:sound/locked');
        return;
    }
    await walkThroughDoor(player, object, OPEN_GALLERY_DOOR, false);
    endRun(player, [JEWEL]);
};
const upToGallery = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    await player.delayManager.scriptDelay(0);
    // Whoever stands here gave their run up at the door
    endRun(player, [JEWEL]);
    // The gallery is drawn a level up and walked on this one: the cache marks its floor as a bridge
    player.teleport(beyond(object, -2));
};
const downFromGallery = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(CLIMB);
    await player.delayManager.scriptDelay(0);
    await putOut(player);
};

/**
 * The safes, whose lines and times are on film (3gz1D3Zgywc, 1 September 2006, 4:33; the trap, -HJRUMNkQnk, 3:14). Any of the eight is
 * as good as the next.
 *
 * UNVERIFIED (CW-94): the odds, which are Jagex's own as Mod Ash gave them for OSRS on 27 March and 1 November 2020: a number from 0 to
 * 199 over what is left of the player's Thieving is an even chance of a trap, or else a level lost; then a kit 48 times in 128, and a
 * piece of the outfit for the rest. There it is in a crate to choose from since 1 June 2017, in an order from 18 May; before that,
 * any of the five. The 435 has no crate. A source from before 2007 would settle it.
 */
const ROLLED_OUT_OF = 200;
const KIT = 'rs:rogue_kit';
const KITS = { in: 128, weight: 48 };
const OUTFIT = ['rs:rogue_mask', 'rs:rogue_top', 'rs:rogue_trousers', 'rs:rogue_gloves', 'rs:rogue_boots'];
const FLOOR_SPIKES = 7227;
const GROUND_DECORATION = 22;
const CRACK = { start: 2247, end: 2249 };
const RISE = 1111;

const springUnderfoot = async (player: Player): Promise<void> => {
    const { instance, position } = player;
    const { x, y, level } = position;
    const spikes = { objectId: FLOOR_SPIKES, x, y, level, type: GROUND_DECORATION, orientation: 0 } as LandscapeObject;
    instance.spawnGameObject(spikes);
    instance.animateGameObject(spikes, RISE);
    await schedule(3);
    instance.despawnGameObject(spikes);
};

const crackSafe = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!runOf(player)) {
        return;
    }
    let trapped = false;
    await onObstacle(player, async () => {
        player.sendMessage('You start cracking the safe.');
        player.playAnimation(CRACK.start);
        player.playSound('rs:sound/safe_crack');
        await pDelay(1);
        if (randomBetween(0, ROLLED_OUT_OF - 1) > player.skills.getLevel('thieving')) {
            trapped = randomBetween(0, 1) === 0;
            if (trapped) {
                return;
            }
            spend(player, 'thieving', 1);
        }
        const found = randomBetween(1, KITS.in) <= KITS.weight ? KIT : OUTFIT[randomBetween(0, OUTFIT.length - 1)];
        player.playAnimation(CRACK.end);
        player.playSound('rs:sound/rogue_safe_open');
        player.sendMessage('You get some loot.');
        giveOrDrop(player, { itemId: gameId(found), amount: 1 });
        void player.instance.replaceGameObject(OPEN_SAFE, object, 5);
        await pDelay(0);
    });
    if (trapped) {
        void springUnderfoot(player);
        await catchOut(player, { player: Seq.SPIKED, sound: 'rs:sound/floor_spikes', line: 'You slip and trigger a trap!' });
        return;
    }
    await putOut(player);
};

const hook = (id: number | number[], options: string, handler: (action: ObjectInteractionAction) => unknown, more = {}): PluginHook => ({
    type: 'object_interaction',
    objectIds: [id].flat().map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    handler,
    ...more,
});

const plugin: ContentPlugin = {
    pluginId: 'rs:rogues_maze_ways',
    hooks: [
        hook(TRAPS, 'search', search),
        hook(BARS, 'enter', bars),
        hook(HOLDS, 'climb', holds, { approachRange: HOLDS_REACH }),
        hook(LOG, 'climb', log),
        hook(PASSAGEWAY, 'enter', passageway),
        hook(GRILL, 'open', grill),
        hook(LOCKED_DOOR, 'pick-lock', pickLock),
        hook(GALLERY_DOOR, 'open', galleryDoor),
        hook(UP_TO_GALLERY, 'enter', upToGallery),
        hook(DOWN_FROM_GALLERY, 'climb-down', downFromGallery),
        hook(SAFE, 'crack', crackSafe),
    ],
};

export default plugin;
