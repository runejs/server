import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { projectileLockOn } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';

/**
 * The Rune Essence mine teleport that finishing Rune Mysteries opens, from 2004scape's essence_mine.rs2: the wizard
 * says the words, casts Curse's spell at the player, and two ticks after it lands they stand in the mine. Its portal
 * sends them back to the wizard who sent them in (saved, as 2004scape's `%exit_essence_mine_coord` is a perm varp).
 */

/** Who sent the player in, and where the portal puts them back. */
export const EXITS = {
    aubury: new Position(3253, 3401, 0),
    sedridor: new Position(3106, 9572, 0),
} as const;
export type EssenceMineExit = keyof typeof EXITS;

/** Where in the mine the player lands: essence_mine_teleports.enum, all in map square 45_75. */
const ARRIVALS: [number, number][] = [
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
];
const MINE_ORIGIN = { x: 45 * 64, y: 75 * 64 };

/** The spell's look, 2004scape's ids: human_castcurse, curse_casting, curse_travel, curse_impact, curse_all. */
const CAST_ANIMATION = 718;
const CASTING_GRAPHIC = 108;
const TRAVEL_GRAPHIC = 109;
const IMPACT_GRAPHIC = 110;
const CURSE_SOUND = 102;
const PORTAL_SOUND = 123;
/** ~player_projectile(npc_coord, coord, uid, curse_travel, 31, 31, 61, 16, 0, 128, 5) */
const TELEPORT_PROFILE = { startHeight: 31, endHeight: 31, delay: 61, slope: 16, length: 0, offset: 128, step: 5 };
/** The incantation; 2004scape keeps it in lower case on purpose. */
const INCANTATION = 'Senventior disthine molenko!';

const EXIT_KEY = 'essenceMineExit';

export const teleportToEssenceMine = async (player: Player, wizard: Npc, exit: EssenceMineExit): Promise<void> => {
    player.interfaceState.closeAllSlots();
    player.savedMetadata[EXIT_KEY] = exit;
    wizard.face(player);
    wizard.say(INCANTATION);
    wizard.playAnimation(CAST_ANIMATION);
    wizard.playGraphics({ id: CASTING_GRAPHIC, height: 92, delay: 0 });
    player.playSound(CURSE_SOUND);
    fireProjectile(wizard, player, TRAVEL_GRAPHIC, flightDistance(wizard, player), TELEPORT_PROFILE);
    player.playGraphics({ id: IMPACT_GRAPHIC, height: 124, delay: 70 });
    await player.delayManager.applyDelay(4);
    const [x, y] = ARRIVALS[Math.floor(random() * ARRIVALS.length)];
    player.teleport(new Position(MINE_ORIGIN.x + x, MINE_ORIGIN.y + y, 0));
};

/** The portal out (loc 2492): back to the wizard who sent the player in, Sedridor if none is known. */
export const usePortal: objectInteractionActionHandler = async ({ player, object }) => {
    const from = new Position(object.x, object.y, object.level);
    // 2004scape: startHeight 15, endHeight 31, no delay, slope 16, offset 128; a flight of 30 cycles to the player
    player.outgoingPackets.sendProjectile(
        from,
        player.position.x - from.x,
        player.position.y - from.y,
        TRAVEL_GRAPHIC,
        15,
        31,
        30,
        projectileLockOn(player),
        0,
        16,
        128,
    );
    player.playGraphics({ id: IMPACT_GRAPHIC, height: 124, delay: 30 });
    player.playSound(PORTAL_SOUND);
    await player.delayManager.applyDelay(1);
    const exit = (player.savedMetadata[EXIT_KEY] as EssenceMineExit | undefined) ?? 'sedridor';
    player.teleport(EXITS[exit] ?? EXITS.sedridor);
};
