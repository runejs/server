import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { projectileLockOn } from '@engine/world/actor/util';
import { landingAround } from '@engine/world/map/landing';
import { Position } from '@engine/world/position';
import { fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';
import { landByTeleport } from '@plugins/items/teleports/crossing';

/**
 * The Rune Essence mine (2004scape's essence_mine.rs2): a wizard teleports the player in with an incantation and a
 * curse cast on them, to one of the mine's landing spots; a portal takes them back to where they came from.
 */

/** Where the mine sends players back to, by who sent them (2004scape's `essence_mine_to_*`). */
export const ESSENCE_MINE_EXITS = {
    aubury: new Position(3253, 3401, 0),
    sedridor: new Position(3106, 9572, 0),
    distentor: new Position(2591, 3086, 0),
    // UNVERIFIED (MR-34): his own tile, as 2004scape's was, but in the cave as The Eyes of Glouphrie rebuilt it on 15 August 2006, where
    // the old tile is part of a machine. A recording of his way back would settle it
    brimstail: new Position(2409, 9817, 0),
    cromperty: new Position(2684, 3322, 0),
};

/** The wizards who send players into the mine, by whose teleport the entrance is known. */
export type EssenceMineEntrance = keyof typeof ESSENCE_MINE_EXITS;

type ArrivalListener = (player: Player, from: EssenceMineEntrance) => void;

const arrivalListeners = new Map<string, ArrivalListener>();

/** Tells other content of each player who lands in the mine, and by whose teleport. `id` names the listener: given again, it takes its own place. */
export const onEssenceMineArrival = (id: string, listener: ArrivalListener): void => {
    arrivalListeners.set(id, listener);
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
/** How far from its spot a player lands, in the mine and back out of it: Lost City 377's, and OSRS recording 70's are a tile off theirs. */
const LANDS_WITHIN = { inside: 1, outside: 2 };

/** Where a player leaving goes back to, kept with them across logins. */
const EXIT_KEY = 'essenceMineExit';
/**
 * The wizard's cast, as OSRS recordings 75 (Aubury) and 91 (Sedridor) show it, both alike: the incantation
 * capitalised; `curse_casting` on the wizard, who does not animate; `curse_travel` to the player; `curse_impact`
 * on them as it lands, 100 cycles on. Two area sounds, heard 10 tiles away: `curse_cast_and_fire` at the wizard,
 * and `curse_hit` at the player as the curse lands.
 */
const INCANTATION = 'Senventior Disthine Molenko!';
const CASTING = 108;
const TRAVEL = 109;
const IMPACT = 110;
const IMPACT_DELAY = 100;
const CAST_SOUND = 127;
const HIT_SOUND = 126;
const CURSE_SOUND_RADIUS = 10;
/** `teleport_all`, once, as a player is out of the portal. */
const TELEPORT_SOUND = 200;
/** As 2004scape's `~player_projectile(npc_coord, coord, uid, curse_travel, 31, 31, 61, 16, 0, 128, 5)`. */
const CURSE_TRAVEL = { startHeight: 31, endHeight: 31, delay: 61, slope: 16, length: 0, offset: 128, step: 5 };
/**
 * The ticks from the curse until the player is gone: into the mine as OSRS recording 70 has it (t855 to t859; the Sorceress's Apprentice
 * does it alike, 1863 t3530 and t3597), out of it in the tick after (70 t1029 to t1030). Lost City 377 has one more each.
 */
const GONE_AFTER = 4;
const OUT_AFTER = 1;
/**
 * The portal's curse: 2004scape's `~player_projectile(loc_coord, coord, uid, curse_travel, 15, 31, 0, 16, 0, 128, 5)`,
 * flying the 30 cycles its OSRS capture notes.
 */
const PORTAL_TRAVEL = { startHeight: 15, endHeight: 31, slope: 16, offset: 128, cycles: 30 };
/** The players who see the portal's curse: those within the client's view of it. */
const VIEW_SIDE = 31;

/** Holds the player for so many ticks. False if they left the world meanwhile. */
const held = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.delayManager.scriptDelay(ticks - 1);
        return true;
    } catch {
        return false;
    }
};

/**
 * A wizard's curse cast on the player, as the recordings show the essence mine's: the incantation, `curse_casting` on
 * the wizard, the curse flying to the player and landing, the two area sounds; then four ticks. False if the player left the world.
 */
export const castCurseTeleport = async (player: Player, wizard: Npc, incantation: string): Promise<boolean> => {
    player.interfaceState.closeAllSlots();
    wizard.say(incantation);
    wizard.playGraphics({ id: CASTING, height: 92 });
    const instance = player.instance.instanceId;
    activeWorld.playLocationSound(wizard.position, instance, CAST_SOUND, 1, CURSE_SOUND_RADIUS, CURSE_SOUND_RADIUS);
    activeWorld.playLocationSound(player.position, instance, HIT_SOUND, 1, CURSE_SOUND_RADIUS, CURSE_SOUND_RADIUS, IMPACT_DELAY);
    fireProjectile(wizard, player, TRAVEL, flightDistance(wizard, player), CURSE_TRAVEL);
    player.playGraphics({ id: IMPACT, height: 124, delay: IMPACT_DELAY });
    return held(player, GONE_AFTER);
};

/**
 * A wizard teleports the player into the essence mine, to one of its landing spots. `from` is whose teleport it is, and so where
 * the mine's portals send them back to.
 */
export const teleportToEssenceMine = async (player: Player, wizard: Npc, from: EssenceMineEntrance): Promise<void> => {
    if (skillTurnTaken(player, { work: 'essence mine', teleport: { runes: [] } })) {
        return;
    }
    const exit = ESSENCE_MINE_EXITS[from];
    player.savedMetadata[EXIT_KEY] = { x: exit.x, y: exit.y, level: exit.level };
    if (!(await castCurseTeleport(player, wizard, INCANTATION))) {
        return;
    }
    const [x, y] = LANDINGS[randomBetween(0, LANDINGS.length - 1)];
    if (landByTeleport(player, landingAround(new Position(x, y, 0), LANDS_WITHIN.inside, player.instance))) {
        arrivalListeners.forEach(listener => listener(player, from));
    }
};

/** Where the mine's portals send a player: where they were sent in from, else the Wizards' Tower's basement. */
export const essenceMineExit = (player: Player): Position => {
    const saved = player.savedMetadata[EXIT_KEY] as { x: number; y: number; level: number } | undefined;
    return saved ? new Position(saved.x, saved.y, saved.level) : ESSENCE_MINE_EXITS.sedridor;
};

/**
 * A portal out, as recorded (OSRS 70, t1029 and t1030): the line, and the curse flies from the portal to the player; the next tick they
 * are back where they came from, with the teleport's sound.
 */
const leave: objectInteractionActionHandler = async ({ player, position }) => {
    if (skillTurnTaken(player, { work: 'essence mine', teleport: { runes: [] } })) {
        return;
    }
    player.sendMessage('You step through the portal...');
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
    if (!(await held(player, OUT_AFTER))) {
        return;
    }
    if (landByTeleport(player, landingAround(essenceMineExit(player), LANDS_WITHIN.outside, player.instance))) {
        player.playSound(TELEPORT_SOUND);
    }
};

export default {
    pluginId: 'rs:essence_mine',
    hooks: [{ type: 'object_interaction', objectIds: ['rs:object/2492'], options: ['use'], walkTo: true, handler: leave }],
};
