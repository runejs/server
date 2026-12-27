import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { onObstacle, pDelay, walkOver, walkOverTo } from '@plugins/skills/agility/obstacles';
import { placeTimer } from '@plugins/world/place-timer';

/**
 * The bridge over the lava to the lever's room, which bears nobody who weighs anything: ikov_dungeon.rs2. Whoever steps on it is walked over.
 * Who falls comes to a ledge below, whose only way on is the ladder out of the dungeon at 2637,9808.
 * tip.it (16 July 2006): "make sure your weight is less than 0kg"; the film sCl0GprumNE, 1:53: "you will lose 20 hitpoints".
 */
const DUNGEON: Area = { x: 2624, y: 9792, w: 64, h: 64, level: 0 };
const BRIDGE: Area = { x: 2648, y: 9828, w: 3, h: 2, level: 0 };
const MIDDLE = 2649;

const LAVA_SPLASH = 69;
const SPLASH_DELAY = 46;
const LAVA = new Position(MIDDLE, 9827, 0);
const LEDGE = new Position(2648, 9826, 0);
const HISS = 'rs:sound/lava_bridge';
/** human_walk_logbalance_stumble. */
const TOTTERS = 764;
const WEST = 3;
const BURNS = 20;

/** The side each stood on before the bridge. */
const cameFrom = new WeakMap<Player, 'west' | 'east'>();

const givesWay = async (player: Player): Promise<void> => {
    player.sendMessage('The bridge gives way under your weight!');
    player.playSound(HISS, 1, 32);
    player.instance.playGraphic(LAVA, LAVA_SPLASH, 0, SPLASH_DELAY);
    player.playAnimation(TOTTERS);
    player.exactMove(LAVA.copy(), 56, WEST, false, 44);
    await pDelay(0);
    if (!activeWorld.playerOnline(player)) {
        return;
    }
    player.overhead('Ow! Hot! Hot!');
    if (!isDying(player)) {
        dealDamage(player, { damage: BURNS, unowned: true, atOnce: true });
    }
    await pDelay(0);
    if (isDying(player)) {
        return;
    }
    player.teleport(LEDGE.copy());
    await pDelay(0);
    player.sendMessage('Good thing that lava was shallow!');
};

const crosses = (player: Player, from: 'west' | 'east'): Promise<void> =>
    onObstacle(player, async () => {
        await walkOverTo(player, new Position(MIDDLE, player.position.y, 0));
        if (!activeWorld.playerOnline(player)) {
            return;
        }
        if (player.carryWeight >= 0) {
            await givesWay(player);
            return;
        }
        await walkOver(player, from === 'west' ? 2 : -2, 0);
    });

const looksUnderfoot = async (player: Player): Promise<number> => {
    const { x } = player.position;
    if (!areaContains(BRIDGE, player.position)) {
        cameFrom.set(player, x < MIDDLE ? 'west' : 'east');
        return 1;
    }
    if (x === BRIDGE.x) {
        // From the west it takes a tick longer, in which one may still turn back
        await activeWorld.ticks(1);
        if (!player.inWorld || !areaContains(BRIDGE, player.position)) {
            return 1;
        }
    }
    await crosses(player, cameFrom.get(player) ?? (x < MIDDLE ? 'west' : 'east'));
    return 1;
};

export const bridgeHooks = placeTimer({ from: DUNGEON, first: 1, comes: looksUnderfoot });
