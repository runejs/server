import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { LARRISSA } from '@plugins/quests/horror-from-the-deep/larrissa';
import { KEY, Stage, does, hasDone, isBridgeMended, isComplete, reaches, stageOf } from '@plugins/quests/horror-from-the-deep/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Sound, glide, hurt, keepsFooting, onObstacle, pDelay, tick, walkOver } from '@plugins/skills/agility/obstacles';
import { SWIMMING, Seq, WATERSPLASH, directionOf } from '@plugins/skills/agility/shortcut-moves';
import { mesbox } from '@plugins/skills/thieving/thieving';
import { takeItems } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The ways to the lighthouse north of the Barbarian Outpost: the basalt rocks along the shore, the broken bridge from the
 * Fremennik Province, and its doorway. Its staircase is with the others (staircases.ts).
 */
/** The rocks, each with the one across two tiles of water that is leapt to from it. */
const PAIRS: [number, [x: number, y: number], number, [x: number, y: number]][] = [
    [4550, [2522, 3595], 4551, [2522, 3597]],
    [4552, [2522, 3600], 4553, [2522, 3602]],
    [4554, [2518, 3611], 4555, [2516, 3611]],
    [4556, [2514, 3613], 4557, [2514, 3615]],
    [4558, [2514, 3617], 4559, [2514, 3619]],
];
const LEADS_TO = new Map(PAIRS.flatMap(([a, atA, b, atB]) => [[a, atB] as const, [b, atA] as const]));
/** Where the step on is not straight ahead, but round the corner of the rocks. */
const STEPS_ASIDE: Record<number, readonly [number, number]> = { 4555: [0, -1] };
/** Those leapt from the ends of the two wide gaps, which teach something. */
const WIDE = [4552, 4553, 4556, 4557];
const WIDE_XP = 2;
/** Whence one may slip, which way they fall in, and how far the tide takes them. */
const SLIPPERY: Record<number, { falls: readonly [number, number]; swept: readonly [number, number] }> = {
    4552: { falls: [-1, 0], swept: [0, -5] },
    4557: { falls: [1, 0], swept: [0, 4] },
};
const SLIP_XP = 0.5;
/** human_wobbleandfall_l. */
const WOBBLES = 770;
const JUMP_NO_LAND = 'rs:sound/jump_no_land';

/** Off the rock on the side, under, and back on the shore they came from. */
const slips = async (player: Player, { falls, swept }: (typeof SLIPPERY)[number], onward: number): Promise<void> => {
    player.sendMessage('You slip on the slimy causeway.');
    const { x, y, level } = player.position;
    await glide(player, WOBBLES, 10, new Position(x + falls[0], y + falls[1], level), 33, 53, onward, 0);
    player.playSound(JUMP_NO_LAND);
    player.overrideStance(SWIMMING);
    player.instance.playGraphic(player.position, WATERSPLASH, 0, 3);
    player.playSound(Sound.POOL_PLOP);
    await pDelay(0);
    await walkOver(player, swept[0], swept[1]);
    player.sendMessage('The tide sweeps you back to shore.');
    player.overrideStance(null);
    hurt(player, randomBetween(1, 10));
    player.skills.addExp('agility', SLIP_XP);
};

/**
 * Lost City 289's basalt_rocks.rs2: from the rock clicked to its fellow, and a step on from there, which its author saw on film and which Old School
 * has no more.
 *
 * UNVERIFIED (CW-43): that it was so in 2006, and that nobody is asked for a level. A film or a recording of one of these would settle it.
 */
const jumpAcross = ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const [x, y] = LEADS_TO.get(object.objectId)!;
    const [dx, dy] = [Math.sign(x - object.x), Math.sign(y - object.y)];
    const onward = directionOf(dx, dy);
    return onObstacle(player, async () => {
        if (player.position.x !== object.x || player.position.y !== object.y) {
            await pDelay(0);
            player.teleport(new Position(object.x, object.y, player.position.level));
            await pDelay(1);
        }
        const slippery = SLIPPERY[object.objectId];
        if (slippery && !keepsFooting(player, 5, 255)) {
            return slips(player, slippery, onward);
        }
        await glide(player, Seq.STONE_LEAP, 19, new Position(x, y, player.position.level), 47, 59, onward, 1);
        player.playSound(JUMP_NO_LAND);
        await walkOver(player, ...(STEPS_ASIDE[object.objectId] ?? ([dx, dy] as const)));
        if (WIDE.includes(object.objectId)) {
            player.skills.addExp('agility', WIDE_XP);
        }
    });
};

/** The broken bridge, edged along westward as recorded (cap90 t4543 to t4553), and eastward as its mirror. */
const BRIDGE = { west: 4615, east: 4616 };
/** The recorded player had 6 (55,160 to 55,166), in a League that gives twelve times the ordinary. */
const BRIDGE_XP = 0.5;
const WESTWARD = { stance: scriptedStance(755, 754, 755), out: 758 };
const EASTWARD = { stance: scriptedStance(757, 756, 757), out: 759 };
const FALLS_IN = 1115;
/** Before the planks are on it: leapt over, or fallen short of the other side of. */
const leapsBridge = async (player: Player, object: LandscapeObject, way: 1 | -1): Promise<void> => {
    if (player.position.x !== object.x || player.position.y !== object.y) {
        await pDelay(0);
        await walkOver(player, object.x - player.position.x, object.y - player.position.y);
    }
    // On the player's own level: the map has the bridge's halves one up
    const over = new Position(object.x + 2 * way, object.y, player.position.level);
    if (keepsFooting(player, 5, 255)) {
        await glide(player, Seq.STONE_LEAP, 30, over, 58, 70, directionOf(way, 0), 1);
        await walkOver(player, way, 0);
    } else {
        await glide(player, FALLS_IN, 20, over, 30, 49, directionOf(way, 0), 2);
        hurt(player, randomBetween(1, 5));
    }
    player.skills.addExp('agility', BRIDGE_XP);
};
const crossBridge = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const way = object.objectId === BRIDGE.east ? -1 : 1;
    if (!isBridgeMended(player)) {
        return onObstacle(player, () => leapsBridge(player, object, way));
    }
    const edge = way < 0 ? WESTWARD : EASTWARD;
    return onObstacle(player, async () => {
        await tick();
        // Onto the end clicked, from the bank
        await walkOver(player, object.x - player.position.x, object.y - player.position.y);
        await pDelay(1);
        player.overrideStance(edge.stance);
        player.playSound(Sound.BALANCING_LEDGE, 3, 10);
        await walkOver(player, way, 0);
        await tick();
        await walkOver(player, way, 0);
        await tick();
        player.playAnimation({ id: edge.out, delay: 20 });
        await tick();
        player.overrideStance(null);
        player.skills.addExp('agility', BRIDGE_XP);
    });
};

const PLANK = 'rs:plank';
const NAILS = { key: 'rs:steel_nails', each: 30 };
const HAMMERS = 898;
/** A plank for either side. Thirty nails: tip.it, September 2006; Lost City 289, from before a bar made fifteen, has four. */
const mendsBridge = ({ player, object, item }: ItemOnObjectAction): void => {
    const side = object.objectId === BRIDGE.west ? 'westPlank' : 'eastPlank';
    if (stageOf(player) === Stage.notStarted) {
        player.sendMessage('You have no reason to do that.');
    } else if (item.itemId !== gameId(PLANK)) {
        mesbox(player, "That won't help fix the bridge.");
    } else if (hasDone(player, side)) {
        mesbox(player, 'You have already fixed this half of the bridge.');
    } else if (player.inventory.amount(gameId(NAILS.key)) < NAILS.each) {
        mesbox(player, `You need ${NAILS.each} steel nails to attach the plank with.`);
    } else if (!player.inventory.has('rs:hammer')) {
        mesbox(player, 'You need a hammer to hammer the nails in with.');
    } else {
        player.playAnimation(HAMMERS);
        player.playSound('rs:sound/anvil_4');
        player.removeFirstItem(PLANK);
        takeItems(player, gameId(NAILS.key), NAILS.each);
        does(player, side);
        mesbox(
            player,
            isBridgeMended(player)
                ? 'You have now made a makeshift walkway over the bridge.'
                : 'You create half a makeshift walkway out of the plank.',
        );
    }
};

/** The doorway stands open two ticks where it is, and the player steps through on the first (cap90 t4599, cap91 t11937). */
const DOORWAY = { shut: 4577, open: 4578, ticks: 2 };
/**
 * Behind it whoever has not saved Jossik finds the lighthouse as he left it, its light out: another one, over the sea, whose own doorway leads
 * back out of this one.
 */
const IN_THE_DARK: [x: number, y: number] = [2445, 4596];
const IN_THE_LIGHT: [x: number, y: number] = [2509, 3636];
const stepsThrough = async (player: Player, object: LandscapeObject, [x, y]: [number, number], way: 1 | -1): Promise<void> => {
    const door = { ...object, x, y } as LandscapeObject;
    if (object.x !== x) {
        player.teleport(new Position(x, way > 0 ? y - 1 : y, 0));
        await pDelay(0);
    }
    void player.instance.replaceGameObject(DOORWAY.open, door, DOORWAY.ticks);
    player.playSound(soundIds.openDoor);
    await walkOver(player, 0, way);
};
const LARRISSA_HEARS = 8;
const unlocksDoor = (player: Player): void => {
    if (player.removeFirstItem(KEY) === -1) {
        player.sendMessage('This door is locked securely shut.');
        return;
    }
    does(player, 'doorUnlocked');
    player.sendMessage('You unlock the Lighthouse front door.');
};
const throughDoorway = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    // It closes the south side of its own tile
    if (player.position.y >= object.y) {
        return onObstacle(player, () => stepsThrough(player, object, IN_THE_LIGHT, -1));
    }
    if (isComplete(player)) {
        return onObstacle(player, () => stepsThrough(player, object, IN_THE_LIGHT, 1));
    }
    const isOpen = hasDone(player, 'doorUnlocked');
    if (stageOf(player) >= Stage.entered || (isOpen && isBridgeMended(player))) {
        reaches(player, Stage.entered);
        return onObstacle(player, () => stepsThrough(player, object, IN_THE_DARK, 1));
    }
    const larrissa = isOpen && npcNear(player, LARRISSA.outside, LARRISSA_HEARS);
    if (larrissa) {
        await dialogue(
            [player, { npc: larrissa, key: 'larrissa' }],
            [
                larrissa => [
                    Mood.neutral,
                    `Please adventurer... We are both curious as to what has happened in that lighthouse, but you need to fix the bridge for me!`,
                ],
            ],
        );
        return;
    }
    unlocksDoor(player);
};
const keyOnDoorway = ({ player }: ItemOnObjectAction): void => {
    if (hasDone(player, 'doorUnlocked')) {
        player.sendMessage('You have already unlocked the Lighthouse door.');
    } else {
        unlocksDoor(player);
    }
};

const hook = (ids: number[], options: string, handler: (action: ObjectInteractionAction) => unknown, more = {}) => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    handler,
    ...more,
});

export default {
    pluginId: 'rs:lighthouse',
    hooks: [
        hook([...LEADS_TO.keys()], 'jump-across', jumpAcross),
        hook([BRIDGE.west, BRIDGE.east], 'cross', crossBridge),
        hook([DOORWAY.shut], 'walk-through', throughDoorway, { scriptArriveDelay: true }),
        { type: 'item_on_object', objectIds: `rs:object/${DOORWAY.shut}`, itemIds: KEY, walkTo: true, handler: keyOnDoorway },
        {
            type: 'item_on_object',
            objectIds: [`rs:object/${BRIDGE.west}`, `rs:object/${BRIDGE.east}`],
            walkTo: true,
            handler: mendsBridge,
        },
    ],
};
