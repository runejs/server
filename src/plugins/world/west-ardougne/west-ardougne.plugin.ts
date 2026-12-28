import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { type ManholeKind, coverHooks, uncover } from '@plugins/objects/manholes/manhole.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { Glide, Sound, glide, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The ways in and about West Ardougne, as Lost City 377 has them (area_ardougne_west's doors, fence, manhole and sewerpipe, and
 * area_combat_training_camp): the wall's great doors, the plague house, the Rehnisons', Bravek's office, the mourners'
 * headquarters, the training camp's gate and the sewer. Whoever is inside can always let themselves out.
 *
 * UNVERIFIED (CW-37): each is open to all only because Plague City and Biohazard are not built; in 2006 their stages kept them.
 * Registering either quest shuts its own to those who have not finished it, with Lost City's refusals; what a player halfway
 * through may enter is for the quest to add.
 */
const PLAGUE_CITY = 'rs:plague_city';
const BIOHAZARD = 'rs:biohazard';

const keptBy = (player: Player, quest: string): boolean =>
    !!findQuest(quest) && !questStageReached(questProgressOf(player, quest), 'complete');

type Refusal = (player: Player) => unknown;
const says =
    (npc: string, text: string): Refusal =>
    player =>
        dialogue([player, { npc, key: 'keeper' }], [keeper => [Mood.angry, text]]);
// The dialogue goes by the parameter's name: `text` is a plain box
const tells =
    (message: string): Refusal =>
    player =>
        dialogue([player], [text => message]);

/** Doors walked through rather than opened for good: the leaf each swings to, and what keeps a player out. */
const DOORS: Record<number, { leaf: number; quest: string; refuse: Refusal }> = {
    // The plague house and its neighbour
    2535: { leaf: 2536, quest: PLAGUE_CITY, refuse: tells("The door won't open.\nYou notice a black cross on the door.") },
    2537: { leaf: 2538, quest: PLAGUE_CITY, refuse: says('rs:ted_rehnison', "Go away. We don't want any.") },
    2528: { leaf: 2529, quest: PLAGUE_CITY, refuse: says('rs:bravek', "Go away, I'm busy! I'm... Umm... In a meeting!") },
    // The mourners' headquarters, below and upstairs
    2036: { leaf: 2037, quest: BIOHAZARD, refuse: says('rs:mourner:357', 'Who are you? Go away!') },
    2034: { leaf: 2035, quest: BIOHAZARD, refuse: player => player.sendMessage('The mourner is refusing to open the door.') },
};
const throughDoor = ({ player, object }: ObjectInteractionAction): unknown => {
    const { leaf, quest, refuse } = DOORS[object.objectId];
    const entering = onDoorAxis(player, object);
    return entering && keptBy(player, quest) ? refuse(player) : walkThroughDoor(player, object, leaf, entering);
};

const CAMP_GATE = { left: 2039, right: 2041, leftOpen: 2040, rightOpen: 2042 };
const guardKeepsOut = says('rs:guard:4', 'This is a restricted area.\nYou can only enter under the authority of King Lathas.');
const campGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const entering = onDoorAxis(player, object);
    if (entering && keptBy(player, BIOHAZARD)) {
        // UNVERIFIED (RT-1): the message: both games' transcripts (Guard (Combat Training Camp)), so of August 2007 or before; Lost City has none
        if (await guardKeepsOut(player)) {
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
        if (keptBy(player, BIOHAZARD)) {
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

const MANHOLE: ManholeKind = { closed: 'rs:object/2543', open: 'rs:object/2544', cover: 'rs:object/2545', ticks: standsFor(500) };
const MANHOLE_AT = new Position(2529, 3303, 0);
const BY_THE_MANHOLE = new Position(2529, 3304, 0);
const BY_THE_PIPE = new Position(2514, 9739, 0);
const GARDEN = new Position(2566, 3331, 0);
const BEND_DOWN = 827;
const REACH_UP = 828;
const PIPE_SQUEEZE = 749;

const downManhole: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You climb down through the manhole.');
    player.playAnimation(BEND_DOWN);
    await player.delayManager.applyDelay(1);
    player.teleport(BY_THE_PIPE.copy());
};

/** Up the sewer pipe into the town, the manhole's cover pushed off. */
const upPipe = ({ player, object }: ObjectInteractionAction): unknown => {
    if (keptBy(player, PLAGUE_CITY)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    return onObstacle(player, async () => {
        await walkOverTo(player, new Position(object.x, object.y + 1, object.level));
        player.playSound(Sound.SQUEEZE_IN);
        player.sendMessage('You climb through the sewer pipe.');
        const { x, y, level } = player.position;
        await glide(player, PIPE_SQUEEZE, 30, new Position(x, y - 3, level), 30, 126, Glide.SOUTH, 5);
        player.teleport(BY_THE_MANHOLE.copy());
        const { object: shut, cacheOriginal } = activeWorld.findObjectAtLocation(player, 2543, MANHOLE_AT);
        if (shut && cacheOriginal) {
            void uncover(player.instance, shut, MANHOLE);
        }
    });
};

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
        hook(Object.keys(DOORS).map(Number), 'open', throughDoor),
        hook([CAMP_GATE.left, CAMP_GATE.right], 'open', campGate),
        hook([WALL.left, WALL.right], 'open', wallDoors),
        hook([FENCE], 'squeeze-through', looseFence),
        ...coverHooks(MANHOLE),
        hook([MANHOLE.open], 'climb-down', downManhole),
        hook([2542], 'climb-up', upPipe),
        hook([2533], 'climb', upMudPile),
    ],
};
