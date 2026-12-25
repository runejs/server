import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { startCombat } from './core/combat-loop';
import { combatStateOf, isDying } from './core/combat-state';
import { dealDamage } from './core/hits';
import { npcStrategy } from './core/strategies/npc';

/**
 * The wall beasts of the Lumbridge Swamp Caves (gap 15): a hole in the wall (1826) that reaches for whoever ends a tick
 * on the tile in front of it, directly south of the hole on every one of the seven. A spiny helmet foils the grab: the
 * beast (1827) is drawn out where it can be fought, and goes back into the wall if left alone. Without one the player
 * is caught and hurt, and the hole stays a hole.
 *
 * Recorded (r227, two repels by research's own player and five kills by another; research/SLAYER-FAMILIES.md): the
 * trigger on the end-of-tick tile and the dropped route, the repel two ticks later with its message, 1805 and the
 * foiled sound 895, the beast's first claw two ticks after that, its return to the wall 18 ticks after the repel or its
 * last swing (1801), that it never leaves the wall (its config's max_range of 0), and the hole back two ticks after the beast falls (its death_ticks and the hole's respawn_time).
 *
 * Not recorded, the grab itself: its sequences pair by frame length in the cache (1806 with the player's 1809, the hold
 * 1807 with 1810, the release 1808 with 1811), the sounds by their names (893 attack, 897 swipe), the damage the
 * wiki's 18 at most as 2009scape rolls it (1 to 18), the hold 2009scape's 8 ticks. That the grab comes when the repel
 * would is assumed. A hole reaches for a player who arrives on its tile, not one already standing there when it came
 * back (no source settles it; otherwise a player without a helmet would be caught again as soon as they were let go).
 * UNVERIFIED (MR-2): the grab's moment, its 8 ticks, its damage, and whom it reaches for. A recording of a player without
 * a spiny helmet would settle all four.
 */

const HOLE = 'rs:hole_in_the_wall';
const BEAST = 'rs:wall_beast';
const SPINY_HELMET = 'rs:spiny_helmet';

const REPELLED = 'Your helmet repels the wall beast!';
const FOILED = 1805;
// UNVERIFIED (MT-64), heard in no recording and on no film: wall_beast_attack, wall_beast_foiled, wall_beast_swipe by Jagex's name for
// the sound alone.
const FOILED_SOUND = 895;
const GONE = 1801;

/** Ticks between the tick the hole sees the player on its tile and its reach. */
const REACH_TICKS = 1;
/** Ticks from the repel to the beast's first claw at a player still in reach. */
const FIRST_CLAW_TICKS = 2;
/** Ticks the beast stays out with nothing to fight: from the repel, or from its last swing or hit. */
const STAYS_OUT_TICKS = 18;

const GRAB = { beast: 1806, player: 1809, sound: 893 };
const HOLD = { beast: 1807, player: 1810 };
const RELEASE = { beast: 1808, player: 1811, sound: 897 };
const HELD_TICKS = 8;
const GRAB_MAX_HIT = 18;

/** The tile a hole reaches: the one in front of it, to the south. */
const reachOf = (hole: Npc): { x: number; y: number; level: number } => ({
    x: hole.position.x,
    y: hole.position.y - 1,
    level: hole.position.level,
});

const playersInReach = (hole: Npc): Player[] => {
    const tile = reachOf(hole);
    return activeWorld
        .findNearbyPlayers(hole.position, 3, hole.instance.instanceId)
        .filter(player => player.position.x === tile.x && player.position.y === tile.y && player.position.level === tile.level);
};

const wearsSpinyHelmet = (player: Player): boolean => {
    const helmet = findItem(SPINY_HELMET)?.gameId;
    return helmet !== undefined && player.equipment.items.some(worn => worn?.itemId === helmet);
};

/** Resolves after `ticks` of the NPC's turns, or false once it has left the world. */
const wait = async (npc: Npc, ticks: number, pausable = false): Promise<boolean> => {
    try {
        await npc.tickQueue.requestTicks({ ticks, pausable });
    } catch {
        return false;
    }
    return npc.exists;
};

/** Caught without a helmet: held through the grab, then let go with the damage. */
const grab = async (hole: Npc, player: Player): Promise<void> => {
    hole.face(player, false);
    hole.playAnimation(GRAB.beast);
    hole.playSound(GRAB.sound);
    player.playAnimation(GRAB.player);
    player.delayManager.applyDelay(HELD_TICKS).catch(() => undefined);
    if (!(await wait(hole, 1))) return;
    hole.playAnimation(HOLD.beast);
    player.playAnimation(HOLD.player);
    if (!(await wait(hole, HELD_TICKS - 1))) return;
    hole.playAnimation(RELEASE.beast);
    hole.playSound(RELEASE.sound);
    player.playAnimation(RELEASE.player);
    // The wall's blow, which no one can fight back against: no source to retaliate on
    dealDamage(player, { damage: randomBetween(1, GRAB_MAX_HIT) });
};

/** Foiled by the helmet: out of the wall, and in it again once nobody has fought it for a while. */
const drawnOut = async (hole: Npc, player: Player): Promise<void> => {
    player.sendMessage(REPELLED);
    hole.changeType(BEAST);
    combatStateOf(hole).maxHitpoints = hole.skills.hitpoints.level;
    hole.face(player, false);
    hole.playAnimation(FOILED);
    hole.playSound(FOILED_SOUND);
    // On the beast's own count of turns, which is what its fights are marked by (combat-state.ts)
    const out = hole.tickQueue.currentTick;
    // A fight started from a wait swings in that same turn: an actor's queue lands before it acts
    if (!(await wait(hole, FIRST_CLAW_TICKS))) return;
    if (!isDying(hole) && !isDying(player) && playersInReach(hole).includes(player)) {
        startCombat(hole, player, npcStrategy(hole));
    }
    while (await wait(hole, 1)) {
        if (isDying(hole)) return;
        const lastFought = Math.max(out, combatStateOf(hole).lastCombatTick);
        if (hole.tickQueue.currentTick - lastFought >= STAYS_OUT_TICKS) {
            combatStateOf(hole).target = null;
            hole.playAnimation(GONE);
            hole.changeType(HOLE);
            return;
        }
    }
};

/** A hole watches the tile in front of it for as long as it is in the world. */
const watch: npcInitActionHandler = ({ npc: hole }) => {
    const run = async (): Promise<void> => {
        // Whoever stands there already when the hole comes back has not arrived
        let standing = new Set(playersInReach(hole));
        while (await wait(hole, 1, true)) {
            if (hole.key !== HOLE) continue;
            const there = playersInReach(hole);
            const arrived = there.find(player => !standing.has(player) && !isDying(player));
            standing = new Set(there);
            if (!arrived) continue;
            // Only where a tick ends counts: the rest of the player's route is dropped
            arrived.walkingQueue.clear();
            if (!(await wait(hole, REACH_TICKS))) return;
            if (wearsSpinyHelmet(arrived)) {
                await drawnOut(hole, arrived);
            } else {
                await grab(hole, arrived);
            }
            standing = new Set(playersInReach(hole));
        }
    };
    run();
};

const plugin: ContentPlugin = {
    pluginId: 'rs:wall_beast',
    hooks: [{ type: 'npc_init', npcs: HOLE, handler: watch }],
};

export default plugin;
