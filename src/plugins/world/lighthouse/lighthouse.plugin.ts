import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { Sound, onObstacle, pDelay, tick, walkOver } from '@plugins/skills/agility/obstacles';
import { Seq, ShortcutSound, directionOf, walkUpTo } from '@plugins/skills/agility/shortcut-moves';

/**
 * The ways to the lighthouse north of the Barbarian Outpost: the basalt rocks along the shore, the broken bridge from the
 * Fremennik Province, and its doorway. Its staircase is with the others (staircases.ts).
 */
const HORROR = 'rs:horror_from_the_deep';
/**
 * UNVERIFIED (CW-44): the doorway and the bridge are open to all only because Horror from the Deep is not built; in 2006 the
 * bridge wanted mending and the doorway a key, both that quest's. Registering the quest keeps them for those who have done it,
 * and what one halfway through may use is for the quest to add. What a refused click said is not known either.
 */
const keptByQuest = (player: Player): boolean => !!findQuest(HORROR) && !questStageReached(questProgressOf(player, HORROR), 'complete');

/** The rocks, by twos with a leap of two tiles between: each is clicked from its fellow. */
const PAIRS: [number, [x: number, y: number], number, [x: number, y: number]][] = [
    [4550, [2522, 3595], 4551, [2522, 3597]],
    [4552, [2522, 3600], 4553, [2522, 3602]],
    [4554, [2518, 3611], 4555, [2516, 3611]],
    [4556, [2514, 3613], 4557, [2514, 3615]],
    [4558, [2514, 3617], 4559, [2514, 3619]],
];
const ROCKS = new Map(
    PAIRS.flatMap(([a, atA, b, atB]) => [[a, { rock: atA, from: atB }] as const, [b, { rock: atB, from: atA }] as const]),
);

// UNVERIFIED (CW-43): how the leap looks and sounds is that of the stones of Lumbridge Swamp's caves, two tiles as well (cap3308);
// the line for the wrong side is 2009scape's. A recording of one of these would settle both.
const jumpAcross = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { rock, from } = ROCKS.get(object.objectId)!;
    if (player.position.x === rock[0] && player.position.y === rock[1]) {
        player.sendMessage("I can't jump from here.");
        return;
    }
    const { level } = player.position;
    if (!(await walkUpTo(player, new Position(from[0], from[1], level)))) {
        player.sendMessage("I can't jump from here.");
        return;
    }
    await tick();
    return onObstacle(player, async () => {
        const [dx, dy] = [Math.sign(rock[0] - from[0]), Math.sign(rock[1] - from[1])];
        player.playAnimation({ id: Seq.STONE_LEAP, delay: 30 });
        player.playSound(ShortcutSound.JUMP, 1, 35);
        player.exactMove(new Position(rock[0], rock[1], level), 70, directionOf(dx, dy), false, 58);
        await pDelay(2);
    });
};

/** The broken bridge, edged along westward as recorded (cap90 t4543 to t4553), and eastward as its mirror. */
const BRIDGE = { west: 4615, east: 4616 };
/** The recorded player had 6 (55,160 to 55,166), in a League that gives twelve times the ordinary. */
const BRIDGE_XP = 0.5;
const WESTWARD = { stance: scriptedStance(755, 754, 755), out: 758 };
const EASTWARD = { stance: scriptedStance(757, 756, 757), out: 759 };
const crossBridge = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (keptByQuest(player)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const way = object.objectId === BRIDGE.east ? -1 : 1;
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

/** The doorway stands open two ticks where it is, and the player steps through on the first (cap90 t4599, cap91 t11937). */
const DOORWAY = { shut: 4577, open: 4578, ticks: 2 };
const throughDoorway = ({ player, object }: ObjectInteractionAction): Promise<void> | void => {
    // It closes the south side of its own tile
    const leaving = player.position.y >= object.y;
    if (!leaving && keptByQuest(player)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    return onObstacle(player, async () => {
        void player.instance.replaceGameObject(DOORWAY.open, object, DOORWAY.ticks);
        player.playSound(soundIds.openDoor);
        await walkOver(player, 0, leaving ? -1 : 1);
    });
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
        // They walk up to the rock across from it themselves, over two tiles of water from it
        hook([...ROCKS.keys()], 'jump-across', jumpAcross, { walkTo: false, arriveDelay: false }),
        hook([BRIDGE.west, BRIDGE.east], 'cross', crossBridge),
        hook([DOORWAY.shut], 'walk-through', throughDoorway, { scriptArriveDelay: true }),
    ],
};
