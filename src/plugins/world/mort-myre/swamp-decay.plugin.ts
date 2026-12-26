import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { timerTicks } from '@engine/world/actor/player/timer';
import { type Area, areaContains } from '@engine/world/map/area';
import { blockAnimationFor } from '@plugins/combat/core/attack-styles';
import { dealDamage } from '@plugins/combat/core/hits';

/**
 * Mort Myre's decay (Lost City 377's swamp_decay.rs2, and the OSRS wiki's page on it, word for word the same): every two
 * minutes in the swamp it takes 1 to 3 hitpoints, but for one who carries a blessed sickle or stands by Filliman's camp.
 * The count begins on the way in, runs on for one who leaves by any way but the gate to Canifis, and then says it is over.
 */
const SWAMP: Area = { x: 3392, y: 3328, w: 128, h: 128 };
/** The camp, and the grotto beneath it. */
const CAMP: Area[] = [
    { x: 3434, y: 3330, w: 15, h: 15 },
    { x: 3434, y: 9730, w: 15, h: 15 },
];
/** West of this is the Digsite's bank of the Salve: in the swamp's square, but no way into it. */
const SALVE = 3396;
const DECAY_TICKS = 200;
const STENCH = { id: 267, delay: 30, height: 0 };
const DRUIDS_SHIELD = { id: 255, delay: 30, height: 0 };
const FLINCH_DELAY = 30;
const BLESSED_SICKLE = 'rs:silver_sickle_b';

/** Each player's own count, by the run that keeps it. */
const counting = new WeakMap<Player, symbol>();

const carriesSickle = (player: Player): boolean => {
    const sickle = gameId(BLESSED_SICKLE);
    return player.inventory.has(sickle) || player.equipment.has(sickle);
};

/** What the end of two minutes brings; false when the player is out of the swamp and the count is over. */
const decay = (player: Player): boolean => {
    if (CAMP.some(camp => areaContains(camp, player.position))) {
        player.sendMessage('The aura of Fillimans camp protects you from the swamp.');
        player.playGraphics(DRUIDS_SHIELD);
        return true;
    }
    if (!areaContains(SWAMP, player.position)) {
        player.sendMessage('The swamp decay effect is now over.');
        return false;
    }
    if (carriesSickle(player)) {
        player.sendMessage('The blessed sickle prevents the swamp from decaying you.');
        player.playGraphics(DRUIDS_SHIELD);
        return true;
    }
    player.sendMessage('The swamp decays you!');
    player.playAnimation({ id: blockAnimationFor(player), delay: FLINCH_DELAY });
    player.playGraphics(STENCH);
    dealDamage(player, { damage: randomBetween(1, 3) });
    return true;
};

const startCounting = async (player: Player): Promise<void> => {
    if (counting.has(player)) {
        return;
    }
    const run = Symbol('swamp decay');
    counting.set(player, run);
    try {
        do {
            await timerTicks(player, DECAY_TICKS, 'waits');
        } while (counting.get(player) === run && decay(player));
    } catch {
        // Logged out
    }
    if (counting.get(player) === run) {
        counting.delete(player);
    }
};

const entered: areaEnterActionHandler = ({ player, to, teleporting }) => {
    if (teleporting || to.x >= SALVE) {
        void startCounting(player);
    }
};

/** Out over the north edge on foot is out by the gate, the one way there. */
const left: areaLeaveActionHandler = ({ player, to, teleporting }) => {
    if (!teleporting && to.y >= SWAMP.y + SWAMP.h) {
        counting.delete(player);
    }
};

/** UNVERIFIED (GH-2): that the count begins anew for one who logs in there. A recording of a login in the swamp would settle it. */
const loggedIn: playerInitActionHandler = ({ player }) => {
    if (areaContains(SWAMP, player.position) && player.position.x >= SALVE) {
        void startCounting(player);
    }
};

export default {
    pluginId: 'rs:swamp_decay',
    hooks: [
        { type: 'area_enter', areas: SWAMP, handler: entered },
        { type: 'area_leave', areas: SWAMP, handler: left },
        { type: 'player_init', handler: loggedIn },
    ],
};
