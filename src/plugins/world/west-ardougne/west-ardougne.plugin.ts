import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { coverHooks } from '@plugins/objects/manholes/manhole.plugin';
import { isDone as hasDoneBiohazard } from '@plugins/quests/biohazard/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Glide, glide, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import { MANHOLE, climbsDownManhole } from './manhole';

/**
 * The ways in and about West Ardougne that are nobody's but the town's, as Lost City 377 has them (area_ardougne_west's doors, fence and
 * manhole, and area_combat_training_camp): the wall's great doors and the training camp's gate, which open to whoever has done Biohazard,
 * the loose fence, the manhole and the mud pile. Whoever is inside gets out by the manhole at any time. The sewer pipe, the plague house,
 * the Rehnisons' and Bravek's office are Plague City's, the mourners' headquarters Biohazard's.
 */
const CAMP_GATE = { left: 2039, right: 2041, leftOpen: 2040, rightOpen: 2042 };
const CAMP_GUARD = 'rs:guard:4';
const campGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const entering = onDoorAxis(player, object);
    if (entering && !hasDoneBiohazard(player)) {
        const isHeard = await dialogue(
            [player, { npc: CAMP_GUARD, key: 'guard' }],
            [guard => [Mood.neutral, 'This is a restricted area.\nYou can only enter under the authority of King Lathas.']],
        );
        // UNVERIFIED (RT-1): the message: both games' transcripts (Guard (Combat Training Camp)), so of August 2007 or before; Lost City has none
        if (isHeard) {
            player.sendMessage('The gates are locked.');
        }
        return;
    }
    // The sound: UNVERIFIED (MT-71): Lost City's, and in no recording or film with sound; OSRS records iron_door_open at many gates where Lost City has this. A
    // recording of this one opening would settle it
    await walkThroughDoubleDoor(player, object, CAMP_GATE, entering, 'rs:sound/grate_open');
};

/** The wall's two pairs of doors, a pair each side of it, and the tiles before and behind (OSRS's too). */
const WALL = { left: 8738, right: 8739, inside: 2556, outside: 2559, ticks: standsFor(5) };
const WALL_DOORS = [
    [2557, 3299],
    [2557, 3300],
    [2558, 3299],
    [2558, 3300],
];
const wallOpen = new Set<string>();
const openWall = async (player: Player): Promise<void> => {
    const { instance } = player;
    if (wallOpen.has(instance.instanceId)) {
        return;
    }
    wallOpen.add(instance.instanceId);
    const leaves = WALL_DOORS.flatMap(([x, y]) =>
        [WALL.left, WALL.right].flatMap(id => activeWorld.findObjectAtLocation(player, id, new Position(x, y, 0)).object ?? []),
    );
    // Open, each shows as the other leaf turned about
    const turned = leaves.map(leaf => ({
        ...leaf,
        objectId: leaf.objectId === WALL.left ? WALL.right : WALL.left,
        orientation: (leaf.orientation + 2) & 3,
    }));
    leaves.forEach(leaf => instance.hideGameObject(leaf));
    turned.forEach(leaf => instance.spawnGameObject(leaf));
    await schedule(WALL.ticks);
    turned.forEach(leaf => instance.despawnGameObject(leaf));
    leaves.forEach(leaf => instance.showGameObject(leaf));
    wallOpen.delete(instance.instanceId);
};
const wallDoors = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        player.sendMessage('You pull on the large wooden doors...');
        if (!hasDoneBiohazard(player)) {
            await pDelay(1);
            player.sendMessage('...But they will not open.');
            return;
        }
        player.sendMessage('...You open them and walk through.');
        void openWall(player);
        player.playSound('rs:sound/coffin_open');
        const to = player.position.x < object.x ? WALL.outside : WALL.inside;
        await walkOverTo(player, new Position(to, object.y, 0));
    });

/** The loose fence behind the headquarters: stepped through to its far side. */
const FENCE = 2068;
const STEP_THROUGH = 839;
const looseFence = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        const fence = new Position(object.x, object.y, object.level);
        const beyond = new Position(object.x + 1, object.y, object.level);
        const out = player.position.x > object.x;
        const [start, end] = out ? [beyond, fence] : [fence, beyond];
        if (!player.position.equals(start)) {
            player.teleport(start);
            await pDelay(1);
        }
        player.face(end, false, false, false);
        await pDelay(0);
        await glide(player, STEP_THROUGH, 0, end, 0, 76, out ? Glide.WEST : Glide.EAST, 2);
    });

const GARDEN = new Position(2566, 3331, 0);
const REACH_UP = 828;

/** Up the mud pile, into the garden in East Ardougne. */
const upMudPile: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(REACH_UP);
    await player.delayManager.applyDelay(1);
    player.sendMessage('You climb up the mud pile.');
    player.teleport(GARDEN.copy());
};

const hook = (ids: (number | string)[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: ids.map(id => (typeof id === 'number' ? `rs:object/${id}` : id)),
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:west_ardougne',
    hooks: [
        hook([CAMP_GATE.left, CAMP_GATE.right], 'open', campGate),
        hook([WALL.left, WALL.right], 'open', wallDoors),
        hook([FENCE], 'squeeze-through', looseFence),
        ...coverHooks(MANHOLE),
        hook([MANHOLE.open], 'climb-down', climbsDownManhole),
        hook([2533], 'climb', upMudPile),
    ],
};
