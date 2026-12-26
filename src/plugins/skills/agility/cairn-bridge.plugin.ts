import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { placeTimer } from '@plugins/world/place-timer';
import { Sound, fallDamage, hurt, keepsFooting, onObstacle, tick, walkOver, walkOverTo } from './obstacles';
import { GOING_UNDER, SWIMMING, WATERSPLASH } from './shortcut-moves';

/**
 * The rope bridge to Cairn Isle, which nobody clicks: three ticks after a player comes near, and every twenty after that for as long as
 * they stay, whoever is on it keeps their balance or falls into the river, and swims ashore hurt. The script is Lost City 377's
 * (quest_zombiequeen.rs2, cairn_island_bridge); its ticks, tiles, sounds and lines are as OSRS records a fall (cap73 t2784 to t2799)
 * and two crossings (cap75 t4784 to t4787, cap1102 t15952 to t15955), as are the XP: 10 for the balance, 1 for a fall. That a look
 * which finds the player beside the bridge is followed by the long wait too is seen there as well (cap73 t2835 to t2842).
 *
 * UNVERIFIED (SQ-8): how likely a fall is (Lost City 289's odds, where 377 has the same rough ones for each of its obstacles); each
 * hurt's size, an eleventh of the hitpoints as in Lost City and one, which gives the 3 of 31 recorded; and the player's cries, Lost
 * City's alone, as no recording shows what players are made to say. A film of a fall would settle the cries.
 */
const NEAR_THE_BRIDGE: Area = { x: 2776, y: 2976, w: 8, h: 8, level: 0 };
const BRIDGE: Area = { x: 2776, y: 2979, w: 6, h: 1, level: 0 };
const WEST_END = 2776;
const FIRST_LOOK = 3;
const EACH_LOOK = 20;
const FOOTING = { low: 75, high: 250 };
const BALANCE_XP = 10;
const FALL_XP = 1;
const HURTS = 3;
const HURT_SHARE = 1 / 11;

const STUMBLING = scriptedStance(764, 764);
const SPLASH_DELAY = 3;
const DOWNSTREAM = new Position(2778, 2977, 0);

const fallsIn = (player: Player): Promise<void> =>
    onObstacle(player, async () => {
        player.interrupt('interaction');
        player.walkingQueue.clear();
        const { x, y, level } = player.position;
        player.sendMessage('You fall!');
        player.overrideStance(STUMBLING);
        player.playSound(Sound.STUMBLE_LOOP, 10);
        player.face(new Position(x, y - 2, level), false, false, false);
        await tick();

        player.overrideStance(GOING_UNDER);
        player.forceChat('Ahhhhhhhhhh!');
        await walkOver(player, x === WEST_END ? 1 : -1, -1);

        player.forceChat('Choke!');
        player.instance.playGraphic(player.position, WATERSPLASH, 0, SPLASH_DELAY);
        player.playSound(Sound.POOL_PLOP);
        player.overrideStance(SWIMMING);
        await tick();

        await walkOverTo(player, DOWNSTREAM);
        player.forceChat('Gulp!');
        await walkOver(player, 0, -2);
        await walkOver(player, 1, -2);
        player.forceChat('Cough!');
        await walkOver(player, 1, -2);
        await walkOver(player, 1, 1);
        await tick();

        player.overrideStance(null);
        player.sendMessage('You just manage to drag your pitiful frame onto the river bank.');
        player.sendMessage('Though you nearly drowned in the river!');
        const edge = player.position;
        player.teleport(new Position(edge.x + 1, edge.y - 1, edge.level));
        player.skills.addExp('agility', FALL_XP);
        for (let i = 0; i < HURTS; i++) {
            hurt(player, fallDamage(player, HURT_SHARE));
        }
    });

/** Whether whoever is on the bridge now keeps their balance. */
const crosses = async (player: Player): Promise<number | null> => {
    if (!areaContains(BRIDGE, player.position)) {
        return EACH_LOOK;
    }
    if (!keepsFooting(player, FOOTING.low, FOOTING.high)) {
        await fallsIn(player);
        return null;
    }
    player.sendMessage('You manage to keep your balance on the bridge.');
    player.skills.addExp('agility', BALANCE_XP);
    return EACH_LOOK;
};

export default {
    pluginId: 'rs:cairn_isle_bridge',
    hooks: placeTimer({ from: NEAR_THE_BRIDGE, first: FIRST_LOOK, comes: crosses }),
} as ContentPlugin;
