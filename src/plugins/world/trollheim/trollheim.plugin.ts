import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, hasMark, marks } from '@plugins/quests/troll-stronghold/stages';
import { CLIMBING, Glide, Sound, glide, hurt, keepsFooting, onObstacle, pDelay, walkOver } from '@plugins/skills/agility/obstacles';
import { Seq, directionOf } from '@plugins/skills/agility/shortcut-moves';
import { dadFor, dadSetsUpon } from './dad.plugin';
import { NEEDS_A_REASON, wantsStage } from './trolls-quest';

/**
 * The way over Trollheim, from Burthorpe to the mountain's top and back, as Lost City 377 has it (quest_death.rs2 and
 * quest_troll.rs2): the rocks up to Death Plateau, the rocks beyond it, the trolls' arena and the pass under the ridge. What is
 * asked is asked of those on their way up, and never of those on their way home: a teleport brings players to the top.
 *
 * The rocks beyond Death Plateau want Troll Stronghold begun, and the arena's far doors its champion beaten.
 */
/**
 * Climbing boots, which Tenzing sells to whoever has done Death Plateau. The level is asked of those going up alone, as OSRS's routes have it (the
 * Shortest Path data) of the rocks 3748 at either way in; Lost City asks it both ways, which would keep a player with less up there.
 */
const lacksBoots = (player: Player): boolean => !player.isItemEquipped('rs:climbing_boots');
const LEVEL = 15;
const lacksLevel = (player: Player): boolean => {
    if (player.skills.getLevel('agility') >= LEVEL) {
        return false;
    }
    player.sendMessage(`You need an Agility level of at least ${LEVEL} to attempt this.`);
    return true;
};

const beside = ({ position: { x, y, level } }: Player, dx: number, dy: number): Position => new Position(x + dx, y + dy, level);

/** The rocks between Burthorpe and Death Plateau, three tiles: up in the climbing gait, down backwards. */
const PLATEAU_ROCKS = { top: 3722, bottom: 3723 };
const plateauRocks = ({ player, object }: ObjectInteractionAction): unknown => {
    const up = object.objectId === PLATEAU_ROCKS.bottom;
    if (up && lacksBoots(player)) {
        player.sendMessage('You need climbing boots to negotiate these rocks.');
        return;
    }
    return onObstacle(player, async () => {
        await pDelay(0);
        if (up) {
            player.playSound(Sound.CLIMBING_LOOP, 4);
            player.overrideStance(CLIMBING);
            await walkOver(player, 0, 2);
            player.overrideStance(null);
            player.teleport(beside(player, 0, 1));
            return;
        }
        player.playSound(Sound.CLIMBING_LOOP, 4, 10);
        await glide(player, Seq.CLIMB_ROCKS, 10, beside(player, 0, -3), 10, 90, Glide.NORTH, 2);
        player.playAnimation(-1);
    });
};

/** The boulders, each with the side of it that is on the way up: over it and down the other side, or a slip and three damage. */
const BOULDER = 3748;
const STEP_OVER = 839;
const STUMBLE_BACK = 846;
const SLIP_DAMAGE = 3;
/** From south of Death Plateau's and the ones to the west, and from the west of the one by Rellekka; the pair on top is level. */
const goingUp = (player: Player, { x, y }: { x: number; y: number }): boolean =>
    y === 3612 || y === 3628 ? player.position.y < y : x === 2821 ? player.position.x < x : false;
/** Those of them that are the way in from outside. */
const isWayIn = ({ x, y }: { x: number; y: number }): boolean => y === 3612 || x === 2821;
const boulder = ({ player, object }: ObjectInteractionAction): unknown => {
    if (goingUp(player, object)) {
        if (isWayIn(object) && wantsStage(player, 1)) {
            player.sendMessage(NEEDS_A_REASON);
            return;
        }
        if (lacksLevel(player)) {
            return;
        }
        if (object.y === 3612 && lacksBoots(player)) {
            player.sendMessage("You'll need some climbing boots to go that way.");
            return;
        }
    }
    return onObstacle(player, async () => {
        const [dx, dy] =
            player.position.y !== object.y ? [0, Math.sign(object.y - player.position.y)] : [player.position.x > object.x ? -1 : 1, 0];
        player.sendMessage('You climb onto the rock...');
        player.face(new Position(object.x, object.y, object.level), false);
        if (!keepsFooting(player, 95, 305)) {
            await pDelay(0);
            player.playAnimation(STUMBLE_BACK);
            player.sendMessage('...but you slip back down.');
            hurt(player, SLIP_DAMAGE);
            return;
        }
        player.sendMessage('...and step down the other side.');
        player.playSound(Sound.CLIMBING_LOOP, 3, 4);
        const over = new Position(object.x + dx, object.y + dy, player.position.level);
        await glide(player, STEP_OVER, 0, over, 0, 60, directionOf(dx, dy), 2);
    });
};

/** The two rock faces between Death Plateau and the arena, three tiles: down one side backwards, up the other in the climbing gait. */
const FACES = { top: 3790, bottom: 3791 };
const FACE_ROLL = [125, 250] as const;
const FACE_XP = 1;
const rockFace = ({ player, object }: ObjectInteractionAction): unknown => {
    const way = player.position.x < object.x ? 1 : -1;
    if (way > 0 && lacksLevel(player)) {
        return;
    }
    const falls = !keepsFooting(player, ...FACE_ROLL);
    const down = object.objectId === FACES.top;
    return onObstacle(player, async () => {
        await pDelay(0);
        if (down) {
            await glide(player, Seq.CLIMB_DOWN_ROCKS, 15, beside(player, 3 * way, 0), 0, 90, directionOf(-way, 0), 0);
            if (falls) {
                player.playSound(Sound.STUMBLE_LOOP, 10);
                player.playAnimation(Seq.CLIMB_FALL);
            }
            await pDelay(1);
            player.playAnimation(-1);
        } else {
            player.overrideStance(CLIMBING);
            await walkOver(player, 2 * way, 0);
            if (falls) {
                player.playSound(Sound.STUMBLE_LOOP, 10);
                await glide(player, Seq.CLIMB_FALL, 0, beside(player, -2 * way, 0), 0, 50, directionOf(way, 0), 1);
                player.playAnimation(-1);
            } else {
                await walkOver(player, way, 0);
            }
            player.overrideStance(null);
        }
        if (falls) {
            player.sendMessage('You fall and hurt yourself.');
            player.overhead('Ouch');
        }
        player.skills.addExp('agility', FACE_XP);
        if (falls) {
            hurt(player, Math.floor((player.skills.getLevel('hitpoints') * 5) / 100) + 1);
        }
    });
};

/** The arena's doors, two at either end, each opening its own way. */
const ARENA_DOORS = { entrance: [3782, 3783], exit: [3785, 3786] };
const OPEN_ARENA_DOOR = 3784;
const TURNS_BACK = [3782, 3786];
const NO_HUMAN_PASS: DialogueTree = [dad => [Mood.angry, 'No human pass through arena without defeating Dad!']];
const dadCalls = (player: Player): Promise<boolean> => dialogue([player, { npc: 'rs:dad', key: 'dad' }], NO_HUMAN_PASS);
const arenaDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const onAxis = onDoorAxis(player, object);
    // From inside the arena, north to the pass
    if (ARENA_DOORS.exit.includes(object.objectId) && !onAxis && wantsStage(player, Stage.beatDad)) {
        await dadSetsUpon(player);
        await dadCalls(player);
        return;
    }
    await walkThroughDoor(player, object, OPEN_ARENA_DOOR, onAxis, {
        mirrored: TURNS_BACK.includes(object.objectId),
        sound: 'rs:sound/iron_door_open',
    });
    // Once, to whoever comes in
    if (ARENA_DOORS.entrance.includes(object.objectId) && !hasMark(player, 'wasToldByDad')) {
        marks(player, 'wasToldByDad');
        if (wantsStage(player, Stage.beatDad)) {
            await dadFor(player);
        }
        await dadCalls(player);
    }
};

/** The pass under the ridge, by the way each mouth faces, south and north; and Eadgar's cave: the one on the ground stands empty, and he is at home in the other to whoever has freed him. */
const PASS = { entrance: 3757, exit: 3758 };
const [SOUTH_IN, NORTH_IN] = [new Position(2907, 10019, 0), new Position(2907, 10035, 0)];
const [SOUTH_OUT, NORTH_OUT] = [new Position(2904, 3643, 0), new Position(2908, 3654, 0)];
const EADGARS_CAVE = {
    entrance: 3759,
    exit: 3760,
    empty: new Position(2893, 10074, 0),
    home: new Position(2893, 10074, 2),
    outside: new Position(2893, 3671, 0),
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
    pluginId: 'rs:trollheim',
    hooks: [
        hook([PLATEAU_ROCKS.top, PLATEAU_ROCKS.bottom], 'climb', plateauRocks),
        hook([BOULDER], 'climb', boulder, { scriptArriveDelay: true }),
        hook([FACES.top, FACES.bottom], 'climb', rockFace),
        hook([...ARENA_DOORS.entrance, ...ARENA_DOORS.exit], 'open', arenaDoor),
        hook([PASS.entrance], 'enter', ({ player, object }) => player.teleport(object.orientation === 0 ? SOUTH_IN : NORTH_IN)),
        hook([PASS.exit], 'exit', ({ player, object }) => player.teleport(object.orientation === 0 ? NORTH_OUT : SOUTH_OUT)),
        // A tick after the player gets there, in and out, as recorded (cap739 t783 and t1120)
        hook([EADGARS_CAVE.entrance], 'enter', ({ player }) =>
            player.teleport(hasMark(player, 'freedEadgar') ? EADGARS_CAVE.home : EADGARS_CAVE.empty),
        ),
        hook([EADGARS_CAVE.exit], 'exit', ({ player }) => player.teleport(EADGARS_CAVE.outside)),
    ],
};
