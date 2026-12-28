import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { lightsOn } from '@plugins/items/light-sources';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { directionOf, hasAgility } from '@plugins/skills/agility/shortcut-moves';
import { intoTheSunlight } from './fungus';
import { GLOWING_FUNGUS, Stage, reach, stageOf } from './stages';

/**
 * In and out of the mines of Mort Ridge, and between its maps: hauntedmine_misc.rs2 and hauntedmine_darkstairs.rs2, with the movements,
 * cycles and ticks of recording 1768.
 */
const to = (x: number, y: number): Position => new Position(x, y, 0);

/** The cart that blocks the path (t5038 and 5061, one each way). */
const CLIMBS_OVER = { animation: { id: 840, delay: 30 }, sound: { name: 'rs:sound/climb_wall', delay: 40 }, from: 30, cycles: 100 };
const CART_LEVEL = 15;
const CART_WIDTH = 2;

export const climbOverCart: objectInteractionActionHandler = async ({ player, object }) => {
    // UNVERIFIED (CQ-104): the words for whoever cannot. The level is Jagex's (page 1815, 2 November 2006); Lost City asks for none here
    if (!hasAgility(player, CART_LEVEL, `You need an Agility level of ${CART_LEVEL} to climb over this cart.`)) {
        return;
    }
    const { x, y } = player.position;
    const dx = x < object.x ? CART_WIDTH : -CART_WIDTH;
    await onObstacle(player, async () => {
        player.playAnimation(CLIMBS_OVER.animation);
        player.playSound(CLIMBS_OVER.sound.name, 1, CLIMBS_OVER.sound.delay);
        player.exactMove(to(x + dx, y), CLIMBS_OVER.cycles, directionOf(dx, 0), false, CLIMBS_OVER.from);
        await pDelay(2);
    });
};

/** human_crawling, a tick before the landing, which ends it (t5049 to 5054). */
const CRAWLS = { id: 844, delay: 20 };

interface Tunnel {
    to: Position;
    out?: true;
}

export const TUNNELS: Record<number, Tunnel> = {
    4913: { to: to(3436, 9637) },
    4914: { to: to(3405, 9631) },
    4915: { to: to(3409, 9623) },
    4920: { to: to(3441, 3232), out: true },
    4921: { to: to(3429, 3233), out: true },
    4922: { to: to(3428, 3225), out: true },
};

/** Gives up quietly when the player has gone meanwhile. */
const aTickLater = async (player: Player): Promise<boolean> => {
    try {
        await player.delayManager.scriptDelay(0);
        return true;
    } catch {
        return false;
    }
};

export const crawl: objectInteractionActionHandler = async ({ player, object }) => {
    const tunnel = TUNNELS[object.objectId];
    player.playAnimation(CRAWLS);
    if (!tunnel.out) {
        reach(player, Stage.foundEntrance);
    }
    if (!(await aTickLater(player))) {
        return;
    }
    if (tunnel.out) {
        await intoTheSunlight(player, tunnel.to, 'crawl');
        return;
    }
    player.teleport(tunnel.to.copy());
    player.stopAnimation();
};

/** human_reachforladder, going down as well as up (t5107 to 5707). */
const CLIMBS = 828;

/** What each ladder's map lies off the one it leads to: the player keeps their tile. */
export const LADDERS: Record<number, [dx: number, dy: number]> = {
    4965: [-640, -5056],
    4966: [640, 5056],
    4967: [64, 0],
    4968: [-64, 0],
    4969: [-64, -64],
    4970: [64, 64],
};

export const climbLadder: objectInteractionActionHandler = async ({ player, object }) => {
    const [dx, dy] = LADDERS[object.objectId];
    const { x, y } = player.position;
    player.playAnimation(CLIMBS);
    if (await aTickLater(player)) {
        player.teleport(to(x + dx, y + dy));
    }
};

/** The mine's proper entrance, whose doors on the inside are shut. */
export const walkIn: objectInteractionActionHandler = ({ player }) => player.teleport(to(2792, 4592));

export const walkOut: objectInteractionActionHandler = ({ player }) => intoTheSunlight(player, to(3454, 3242), 'step');

/** The two stairs to the lowest level, by where their tops stand: to its rooms lit, or to a map of the same rooms in the dark. */
const STAIRS = [
    { top: 2692, lit: to(2758, 4454), dark: to(2712, 4593), litFoot: 2755, darkFoot: 2709, back: to(2691, 4437) },
    { top: 2746, lit: to(2811, 4454), dark: to(2730, 4563), litFoot: 2812, darkFoot: 2731, back: to(2750, 4437) },
];

/** Whoever has met Dayth finds the way without a light. */
const seesTheWay = (player: Player): boolean => player.inventory.has(GLOWING_FUNGUS) || stageOf(player) >= Stage.metDayth;

export const walkDown: objectInteractionActionHandler = async ({ player, object }) => {
    const { lit, dark } = STAIRS.find(({ top }) => top === object.x)!;
    if (seesTheWay(player)) {
        if (stageOf(player) >= Stage.rodeLift) {
            reach(player, Stage.broughtLight);
        }
        player.teleport(lit.copy());
        return;
    }
    if (stageOf(player) === Stage.rodeLift) {
        reach(player, Stage.foundDarkness);
    }
    player.teleport(dark.copy());
    if (lightsOn(player).length) {
        // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 289 has the line below for everybody
        await dialogue(
            [player],
            [
                player => [
                    Mood.neutral,
                    `Hey - my light source isn't working! I'd better find a more suitable one before trying to go any further.`,
                ],
            ],
        );
        return;
    }
    await dialogue(
        [player],
        [player => [Mood.neutral, `It's kind of dark down here. I should probably find some form of light before going further.`]],
    );
};

export const walkUp: objectInteractionActionHandler = ({ player, object }) => {
    const { back } = STAIRS.find(({ litFoot, darkFoot }) => litFoot === object.x || darkFoot === object.x)!;
    player.teleport(back.copy());
};
