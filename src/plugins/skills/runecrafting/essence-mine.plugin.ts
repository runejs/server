import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { projectileLockOn } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';

/**
 * The Rune Essence mine (2004scape's essence_mine.rs2): a wizard teleports the player in with an incantation and a
 * curse cast on them, to one of the mine's landing spots; a portal takes them back to where they came from.
 */

/** Where the mine sends players back to, by who sent them (2004scape's `essence_mine_to_*`). */
export const ESSENCE_MINE_EXITS = {
    aubury: new Position(3253, 3401, 0),
    sedridor: new Position(3106, 9572, 0),
    distentor: new Position(2591, 3086, 0),
    brimstail: new Position(2390, 9810, 0),
    cromperty: new Position(2684, 3322, 0),
};

/** The mine's landing spots (2004scape's `essence_mine_teleports`, square 45_75). */
const LANDINGS: [number, number][] = [
    [32, 33],
    [35, 31],
    [33, 26],
    [30, 24],
    [26, 26],
    [28, 35],
    [25, 37],
    [32, 38],
    [43, 46],
    [51, 42],
    [41, 56],
    [55, 46],
    [14, 39],
    [16, 45],
    [19, 58],
    [13, 26],
    [19, 21],
    [16, 9],
    [41, 20],
    [45, 18],
    [41, 11],
    [54, 21],
].map(([x, y]) => [45 * 64 + x, 75 * 64 + y]);

/** Where a player leaving goes back to, kept with them across logins. */
const EXIT_KEY = 'essenceMineExit';
const INCANTATION = 'Senventior disthine molenko!';
/** `human_castcurse`; `curse_casting` on the wizard, `curse_travel` between, `curse_impact` on the player. */
const CAST_ANIMATION = 718;
const CASTING = 108;
const TRAVEL = 109;
const IMPACT = 110;
/** `curse_all`, `teleport_all`. */
const CAST_SOUND = 125;
const TELEPORT_SOUND = 200;
/** As 2004scape's `~player_projectile(npc_coord, coord, uid, curse_travel, 31, 31, 61, 16, 0, 128, 5)`. */
const CURSE_TRAVEL = { startHeight: 31, endHeight: 31, delay: 61, slope: 16, length: 0, offset: 128, step: 5 };
const TELEPORT_TICKS = 4;
/**
 * The portal's curse: 2004scape's `~player_projectile(loc_coord, coord, uid, curse_travel, 15, 31, 0, 16, 0, 128, 5)`,
 * flying the 30 cycles its OSRS capture notes.
 */
const PORTAL_TRAVEL = { startHeight: 15, endHeight: 31, slope: 16, offset: 128, cycles: 30 };
/** The players who see the portal's curse: those within the client's view of it. */
const VIEW_SIDE = 31;

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/**
 * A wizard teleports the player into the essence mine: the incantation, the curse cast and flying to them, four ticks,
 * then one of the mine's landing spots. `exit` is where the mine's portals send them back to.
 */
export const teleportToEssenceMine = async (player: Player, wizard: Npc, exit: Position): Promise<void> => {
    player.interfaceState.closeAllSlots();
    player.savedMetadata[EXIT_KEY] = { x: exit.x, y: exit.y, level: exit.level };
    wizard.say(INCANTATION);
    wizard.playAnimation(CAST_ANIMATION);
    wizard.playGraphics({ id: CASTING, height: 92 });
    player.playSound(CAST_SOUND, 10);
    fireProjectile(wizard, player, TRAVEL, flightDistance(wizard, player), CURSE_TRAVEL);
    player.playGraphics({ id: IMPACT, height: 124, delay: 70 });
    if (!(await wait(player, TELEPORT_TICKS))) {
        return;
    }
    const [x, y] = LANDINGS[randomBetween(0, LANDINGS.length - 1)];
    player.teleport(new Position(x, y, 0));
};

/** Where the mine's portals send a player: where they were sent in from, else the Wizards' Tower's basement. */
export const essenceMineExit = (player: Player): Position => {
    const saved = player.savedMetadata[EXIT_KEY] as { x: number; y: number; level: number } | undefined;
    return saved ? new Position(saved.x, saved.y, saved.level) : ESSENCE_MINE_EXITS.sedridor;
};

/**
 * A portal out: the curse flies from the portal to the player and lands on them, the teleport sound, a tick, then back
 * where they came from.
 */
const leave: objectInteractionActionHandler = async ({ player, position }) => {
    const portal = new Position(position.x, position.y, position.level);
    for (const viewer of activeWorld.findNearbyPlayers(portal, VIEW_SIDE, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            portal,
            player.position.x - portal.x,
            player.position.y - portal.y,
            TRAVEL,
            PORTAL_TRAVEL.startHeight,
            PORTAL_TRAVEL.endHeight,
            PORTAL_TRAVEL.cycles,
            projectileLockOn(player),
            0,
            PORTAL_TRAVEL.slope,
            PORTAL_TRAVEL.offset,
        );
    }
    player.playGraphics({ id: IMPACT, height: 124, delay: 30 });
    player.playSound(TELEPORT_SOUND, 10);
    if (!(await wait(player, 1))) {
        return;
    }
    player.teleport(essenceMineExit(player));
};

export default {
    pluginId: 'rs:essence_mine',
    hooks: [{ type: 'object_interaction', objectIds: ['rs:object/2492'], options: ['use'], walkTo: true, handler: leave }],
};
