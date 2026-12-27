import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { darken, lighten } from '@engine/interface/fade';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { Glide, onObstacle } from '@plugins/skills/agility/obstacles';
import { LADDERS, type Tile } from './waterbirth-ladders';

/**
 * The ways into Waterbirth Island's dungeon and through it: the cave on the shore, the one on top of the mountain, which comes out in
 * the room behind the door-supports, and every ladder down to the Dagannoth Kings and back up (waterbirth-ladders.ts). Recorded in
 * OSRS (captures 86, 91, 1057, 1768, 1863 and 3433): no message, no animation but on the iron ladder, and the player is there
 * at once if they stand beside it, two ticks after their last step if they walked up.
 */
const CAVE_ON_THE_SHORE = 'rs:object/8929';
const CAVE_ON_THE_MOUNTAIN = 'rs:object/8930';
const STEPS = 'rs:object/8966';
const IRON_LADDER = 'rs:object/10177';
const LIGHTHOUSE_LADDER = 'rs:object/10194';

const BEHIND_THE_CAVE: Tile = [2442, 10146, 0];
const ON_THE_SHORE: Tile = [2523, 3740, 0];
const LADDER_ROOM: Tile = [2545, 10143, 0];
// UNVERIFIED (CW-73): 2009scape's tile. A recording or a film of the iron ladder climbed up would settle it.
const MOUNTAIN_TOP: Tile = [2544, 3741, 0];
const FIRST_FLOOR: Tile = [1799, 4406, 3];
/** In the water under the lighthouse, and its shore four tiles east. */
const LIGHTHOUSE_WATER: Tile = [2506, 10018, 0];
const LIGHTHOUSE_SHORE: Tile = [2510, 10018, 0];
const HORROR_FROM_THE_DEEP = 'rs:horror_from_the_deep';

const setDown = (player: Player, [x, y, level]: Tile): void => {
    player.teleport(new Position(x, y, level));
};

const leadsTo =
    (to: Tile): objectInteractionActionHandler =>
    ({ player }) =>
        setDown(player, to);

/** The question at the cave on the shore, as a film of 30 December 2006 has it (YouTube, zitGNbm3N84, at 0:41). */
const enterTheCave: objectInteractionActionHandler = async ({ player }) => {
    let entering = false;
    await dialogue(
        [player],
        [
            options =>
                titled('DANGER! High risk of death!', [
                    "Go in, I don't mind dying!",
                    [execute(() => (entering = true))],
                    "No, I'm holding too much stuff!",
                    [],
                ]),
        ],
    );
    if (entering) {
        setDown(player, BEHIND_THE_CAVE);
    }
};

/** human_reachforladder, down as well as up. */
const CLIMB = 828;

const climbTheIronLadder = async (player: Player, to: Tile): Promise<void> => {
    player.playAnimation(CLIMB);
    await player.delayManager.applyDelay(1);
    setDown(player, to);
};

const askWhichWay: objectInteractionActionHandler = async ({ player }) => {
    let to: Tile | undefined;
    await dialogue(
        [player],
        [
            options =>
                titled('Climb up or down the ladder?', [
                    'Climb Up.',
                    [execute(() => (to = MOUNTAIN_TOP))],
                    'Climb Down.',
                    [execute(() => (to = FIRST_FLOOR))],
                ]),
        ],
    );
    if (to) {
        await climbTheIronLadder(player, to);
    }
};

/** human_swim_ready and human_swim, and pool_plop. */
const SWIMS = scriptedStance(773, 772);
const PLOP_SOUND = 'rs:sound/pool_plop';
/** A stroke's forced movement, in client cycles, as recorded: the client draws the swimmer towards the tile they left till the first. */
const STROKE = { from: 58, to: 60 };

/**
 * The ladder at the far end: "you will find you swim a little and end up in the Lighthouse dungeon" (Jagex's article 2595). There is
 * no way back, and the cellar's own ladders wait for Horror from the Deep, so nobody is let into it without the quest. Recorded in OSRS
 * (1851 t20144 to t20150): it goes dark, a tick later the player is in the water and it lightens, two ticks after that comes the first of
 * four strokes east, a tick each, and with the last they stand.
 */
// UNVERIFIED (CW-75): that the quest is asked for, and the line, both 2009scape's; and of the swim the dark, the sound and the pace, which
// are Old School's alone. A film of 2006 of one climbing it, with the quest and without, would settle them.
const toTheLighthouse: objectInteractionActionHandler = async ({ player }) => {
    if (!questStageReached(questProgressOf(player, HORROR_FROM_THE_DEEP), 'complete')) {
        player.sendMessage('You need to have completed Horror from the Deep in order to do this.');
        return;
    }
    await onObstacle(player, async () => {
        void darken(player);
        await activeWorld.ticks(1);
        if (!activeWorld.playerOnline(player)) {
            return;
        }
        setDown(player, LIGHTHOUSE_WATER);
        // Whoever leaves the world in the water is found on the shore
        const comesOut = player.onLogout(() => setDown(player, LIGHTHOUSE_SHORE));
        player.overrideStance(SWIMS);
        player.playSound(PLOP_SOUND);
        void lighten(player);
        await activeWorld.ticks(1);
        const [shore, y, level] = LIGHTHOUSE_SHORE;
        for (let x = LIGHTHOUSE_WATER[0] + 1; x <= shore; x++) {
            await activeWorld.ticks(1);
            if (!activeWorld.playerOnline(player)) {
                return;
            }
            player.exactMove(new Position(x, y, level), STROKE.to, Glide.EAST, false, STROKE.from);
        }
        comesOut();
        player.overrideStance(null);
    });
};

const way = (
    objectIds: string,
    options: string | string[],
    handler: objectInteractionActionHandler,
    at?: { x: number; y: number; level: number },
): PluginHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    at,
    walkTo: true,
    scriptArriveDelay: true,
    handler,
});

const plugin: ContentPlugin = {
    pluginId: 'rs:waterbirth_ways',
    hooks: [
        way(CAVE_ON_THE_SHORE, 'enter', enterTheCave),
        way(CAVE_ON_THE_MOUNTAIN, 'enter', leadsTo(LADDER_ROOM)),
        way(STEPS, 'climb', leadsTo(ON_THE_SHORE)),
        way(IRON_LADDER, 'climb', askWhichWay),
        way(IRON_LADDER, 'climb-up', ({ player }) => climbTheIronLadder(player, MOUNTAIN_TOP)),
        way(IRON_LADDER, 'climb-down', ({ player }) => climbTheIronLadder(player, FIRST_FLOOR)),
        way(LIGHTHOUSE_LADDER, 'climb-up', toTheLighthouse),
        ...LADDERS.map(({ id, at: [x, y, level], to }) => way(`rs:object/${id}`, ['climb-up', 'climb-down'], leadsTo(to), { x, y, level })),
    ],
};

export default plugin;
