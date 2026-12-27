import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID as SKIPPYS_TALE } from '@plugins/quests/skippy-and-the-mogres/stages';
import { waitsThere } from '@plugins/quests/waits-there';

/**
 * Mudskipper Point's mogres, which come only to a fishing explosive hurled at an ominous fishing spot. Everything here
 * is from OSRS recording 464 (seven lures) but what is marked: the throw, the blast three ticks on, the mogre two after
 * that on its spot's own tile, with a shout, set on the player. Until it is there the player is held: they click to walk from the first tick on, and step in
 * the sixth (t1996, t3115), and a second explosive used on the spot comes to nothing, without a word (OSRS 3299 t17784).
 *
 * Whoever has not heard Skippy's tale out has no reason to throw one: what they say is the OSRS wiki's (Ominous Fishing Spot).
 */
const EXPLOSIVE = 'rs:fishing_explosive:6664';
/** Each spot, and where its mogre climbs out. */
const SPOTS: Record<number, Position> = {
    10087: new Position(2983, 3113, 0),
    10088: new Position(2993, 3107, 0),
    10089: new Position(3004, 3117, 0),
};
const spots = Object.keys(SPOTS).map(id => `rs:object/${id}` as const);

const THROW = 929;
const VIAL_LAUNCH = { id: 50, delay: 0, height: 96 };
const VIAL_TRAVEL = 49;
const VIAL = { startHeight: 41, endHeight: 8, delay: 41, slope: 15, length: 5, offset: 11, step: 5 };
const THROWN_SOUND = 2708;
const EXPLOSION_SOUND = 1487;
/** The farthest throw recorded, and the farthest a script reaches by default. */
const THROW_RANGE = 10;
const TOO_CLOSE = 2;
const BLAST_TICKS = 3;
const CLIMB_OUT_TICKS = 2;
/**
 * How often a mogre looks whether it still has someone to fight: the two that left did so 130 and 390 ticks after they
 * came, long after they had lost the player.
 */
const LOOK_TICKS = 130;
/** All seven recorded (OSRS 3299). */
const SHOUTS = [
    'Da boom-boom kill all da fishies!',
    'I smack you good!',
    'Smash stupid human!',
    'Human scare all da fishies!',
    'Tasty human!',
    'Human hit me on the head!',
    'I get you!',
];

/** The mogre each player has drawn out, by their name: it stays ashore a while without them, and is still theirs when they log in again. */
const mogres = new Map<string, Npc>();

const chebyshev = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** Back into the water once there is nobody left to fight, and its player told so the tick after. */
const diveBack = async (mogre: Npc, player: Player): Promise<void> => {
    try {
        do {
            await mogre.tickQueue.requestTicks({ ticks: LOOK_TICKS, type: QueueType.SOFT });
        } while (combatStateOf(mogre).target !== null || isDying(mogre));
        mogre.despawn();
        await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
        player.sendMessage('Splash! The Mogre dives back into the water to search for fish.');
    } catch {
        // Killed, or the player gone
    } finally {
        if (mogres.get(player.username) === mogre) {
            mogres.delete(player.username);
        }
    }
};

const lure: itemOnObjectActionHandler = async ({ player, object, position }) => {
    if (!questStageReached(questProgressOf(player, SKIPPYS_TALE), 'complete')) {
        await dialogue([player], [player => [Mood.neutral, `Sinister as that fishing spot is, why would I want to explode it?`]]);
        return;
    }
    if (chebyshev(player.position, position) <= TOO_CLOSE) {
        // UNVERIFIED (MO-2): the OSRS wiki's words; whether over the head or in the chatbox no source says
        player.overhead('If this thing explodes, I think I should stand a liiiiittle further away...');
        return;
    }
    if (mogres.get(player.username)?.exists) {
        player.sendMessage('There is already one Mogre attacking you!');
        return;
    }
    if (!takeOne(player, EXPLOSIVE)) {
        return;
    }
    const from = player.position.copy();
    const { instance } = player;
    player.sendMessage('You hurl the shuddering vial into the water...');
    player.face(position);
    player.playAnimation(THROW);
    player.playGraphics(VIAL_LAUNCH);
    player.playSound(THROWN_SOUND);
    for (const viewer of activeWorld.findNearbyPlayers(from, 31, instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            position.x - from.x,
            position.y - from.y,
            VIAL_TRAVEL,
            VIAL.startHeight,
            VIAL.endHeight,
            VIAL.delay + VIAL.length + VIAL.step * chebyshev(from, position),
            0,
            VIAL.delay,
            VIAL.slope,
            VIAL.offset,
        );
    }
    // A script's delay lasts a tick longer than its number
    if (!(await waitsThere(player, BLAST_TICKS - 1))) {
        return;
    }
    player.playSound(EXPLOSION_SOUND);
    if (!(await waitsThere(player, CLIMB_OUT_TICKS - 1))) {
        return;
    }
    const mogre = await activeWorld.spawnNpc('rs:mogre', SPOTS[object.objectId], 'NORTH', 0, instance, { respawn: false });
    mogres.set(player.username, mogre);
    player.sendMessage('...and a Mogre appears!');
    mogre.say(SHOUTS[Math.floor(random() * SHOUTS.length)]);
    turnOn(mogre, player);
    void diveBack(mogre, player);
};

const scaredAway: objectInteractionActionHandler = ({ player }) =>
    void player.sendMessage('Something seems to have scared all the fishes away...');

export default {
    pluginId: 'rs:mogre_lure',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: spots,
            itemIds: EXPLOSIVE,
            walkTo: true,
            approachRange: THROW_RANGE,
            handler: lure,
        },
        { type: 'object_interaction', objectIds: spots, options: ['lure', 'bait'], walkTo: true, handler: scaredAway },
    ],
};
