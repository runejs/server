import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { climb, onObstacle } from '@plugins/skills/agility/obstacles';

/**
 * Yanille's own ways, as Lost City 377 has them (quest_itwatchtower.rs2 and magic_guild.rs2): the Watchtower's ladders, the
 * climb in by its window, and the portals at the top of the Wizards' Guild. The ladders land where OSRS's do (the Shortest Path
 * data).
 *
 * The Watchtower's top floor is on the map twice: over Yanille, and in the north as Watchtower's end leaves it, where the
 * teleport lands. The ladder down is the same from either, so it is the way out for those who teleport there; only those who
 * have done the quest climb up to the second.
 */

/** human_reachforladder: the tower's ladders have it going down as well. */
const REACH = 828;
const LADDERS: Record<number, { way: string; to?: [x: number, y: number, level: number] }> = {
    2833: { way: 'climb-up' },
    17122: { way: 'climb-down', to: [2544, 3112, 0] },
    2796: { way: 'climb-up', to: [2549, 3112, 2] },
    2797: { way: 'climb-down', to: [2549, 3112, 1] },
};
/** The top floor as the quest's end leaves it. */
const TOP_LADDER = 2796;
const TOP_AFTER_QUEST = new Position(2933, 4712, 2);
/** The ladder up from the ground, which the tower's guard keeps, and the quest that has him let a player by. */
const GUARDED = 2833;
const WATCHTOWER = 'rs:watch_tower';
const GUARD = 'rs:tower_guard';

/**
 * UNVERIFIED (CW-40): the ladder is open to all only because Watchtower is not built; in 2006 the guard let up those who had
 * begun it. Registering the quest settles it.
 */
const climbLadder: objectInteractionActionHandler = async ({ player, object }) => {
    if (object.objectId === GUARDED && findQuest(WATCHTOWER) && !questStageReached(questProgressOf(player, WATCHTOWER), 1)) {
        await dialogue([player, { npc: GUARD, key: 'guard' }], [guard => [Mood.angry, "You can't go up there.\nThat's private that is."]]);
        return;
    }
    const { to } = LADDERS[object.objectId];
    const done = !!findQuest(WATCHTOWER) && questStageReached(questProgressOf(player, WATCHTOWER), 'complete');
    const { x, y, level } = player.position;
    player.playAnimation(REACH);
    await player.delayManager.applyDelay(1);
    if (object.objectId === TOP_LADDER && done) {
        player.teleport(TOP_AFTER_QUEST.copy());
        return;
    }
    player.teleport(to ? new Position(...to) : new Position(x, y, level + 1));
};

/** The wall below the tower's window (18 Agility, 31 XP). */
const WALL = { id: 2299, level: 18, xp: 31, to: new Position(2548, 3117, 1) };
const climbWall = ({ player }: ObjectInteractionAction): unknown => {
    if (player.skills.getLevel('agility') < WALL.level) {
        return dialogue([player], [text => `You need an Agility level of ${WALL.level} to climb this wall.`]);
    }
    return onObstacle(player, async () => {
        player.sendMessage('You climb up the wall...');
        player.sendMessage('...and squeeze in through the window.');
        await climb(player, WALL.xp, WALL.to.copy());
    });
};

const PORTALS: Record<number, { place: string; to: [x: number, y: number] }> = {
    2156: { place: "the Wizards' tower", to: [3109, 3159] },
    2157: { place: "the Dark Wizards' tower", to: [2907, 3333] },
    2158: { place: "Thormac the Sorcerer's house", to: [2703, 3406] },
};
const enterPortal: objectInteractionActionHandler = ({ player, object }) => {
    const { place, to } = PORTALS[object.objectId];
    player.sendMessage('You enter the magic portal...');
    player.sendMessage(`You teleport to ${place}.`);
    player.teleport(new Position(to[0], to[1], 0));
};

/** The lever at the tower's top, which sets off the shield at Watchtower's end: before that it does nothing, and says so. */
const LEVER = 2794;
/** human_leverdown. */
const PULL_DOWN = 834;
const pullLever: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You pull the lever...');
    player.playAnimation(PULL_DOWN);
    player.playSound('rs:sound/lever');
    await player.delayManager.applyDelay(1);
    player.sendMessage('It had no effect.');
};

const hook = (id: number | string, options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: `rs:object/${id}`,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:yanille',
    hooks: [
        ...Object.entries(LADDERS).map(([id, { way }]) => hook(id, way, climbLadder)),
        hook(WALL.id, 'climb-up', climbWall),
        hook(LEVER, 'pull', pullLever),
        ...Object.keys(PORTALS).map(id => hook(id, 'enter', enterPortal)),
    ],
};
