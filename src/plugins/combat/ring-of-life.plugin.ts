import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { decodeCoord, wildernessLevel } from './core/areas';
import { hitpointsOf, isDying, maxHitpointsOf } from './core/combat-state';
import { PLAYER_RESPAWN } from './core/death';
import { depart, isOutOfReach } from './core/departure';
import { freeTileAround } from './core/squares';
import { isTeleblocked } from './core/teleblock';

/**
 * The ring of life: a wearer whom a hit leaves alive with a tenth of their hitpoints or less is taken to where they would come
 * back from the dead, once, and the ring is gone. Not deeper than level 30 of the Wilderness, nor in the Duel Arena; a blow
 * that kills outright kills (Jagex's Knowledge Base, articles 1938 and 2161, 2 November 2006). Lost City 377's ring_of_life.rs2
 * asks after every hit, one of nothing too, and lands within two tiles.
 *
 * Recorded (OSRS cap1503 t531 to t534): the teleport starts in the tick of the hit, at 9 of 99 and not at 19; they land three
 * ticks later, and only then is the ring gone and the line said. Its capitals are 2006's (Lost City, the OSRS wiki).
 */
// UNVERIFIED (CW-63): that poison does not set it off is Lost City 377's (its poison_damage does not ask), where Jagex's table says
// no more than "if your hitpoints drop below 10%"; that a Tele Block stops it, without a word, is the OSRS wiki's. A film of 2006
// of a wearer poisoned or blocked would settle each.
const RING_OF_LIFE = 'rs:ring_of_life';
const WILDERNESS_LIMIT = 30;
const LANDS_WITHIN = 2;
const ARRIVE_AT = 3;
const TELEPORT_GRAPHIC_HEIGHT = 92;

/** The Duel Arena's six rings, the three with obstacles among them (Lost City 377, duelarena.dbrow). */
const DUEL_ARENA = [
    ['0_52_50_5_44', '0_52_50_29_58'],
    ['0_52_50_36_25', '0_52_50_60_39'],
    ['0_52_50_5_6', '0_52_50_29_20'],
    ['0_52_50_36_44', '0_52_50_60_58'],
    ['0_52_50_5_25', '0_52_50_29_39'],
    ['0_52_50_36_6', '0_52_50_60_20'],
].map(([from, to]) => ({ from: decodeCoord(from), to: decodeCoord(to) }));

const inDuelArena = ({ x, y, level }: Position): boolean =>
    DUEL_ARENA.some(({ from, to }) => level === from.level && x >= from.x && x <= to.x && y >= from.y && y <= to.y);

const wearsRing = (player: Player): boolean => player.getEquippedItem('ring')?.itemId === gameId(RING_OF_LIFE);

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/** Alive, wearing it, and down to a tenth of their hitpoints, rounded down. */
const needsSaving = (player: Player): boolean => {
    const left = hitpointsOf(player);
    return left > 0 && left <= Math.floor(maxHitpointsOf(player) / 10) && !isDying(player) && wearsRing(player);
};

const save = async (wearer: Player): Promise<void> => {
    // An obstacle's fall or a cutscene plays out first: it moves the player itself
    while (wearer.lock.has('cutscene')) {
        await schedule(1);
        if (!isOnline(wearer)) {
            return;
        }
    }
    if (!needsSaving(wearer) || isOutOfReach(wearer) || isTeleblocked(wearer)) {
        return;
    }
    if (wildernessLevel(wearer.position) > WILDERNESS_LIMIT || inDuelArena(wearer.position)) {
        return;
    }
    const landing = freeTileAround(wearer, PLAYER_RESPAWN, 0, LANDS_WITHIN) ?? PLAYER_RESPAWN.copy();
    if (!wearer.lock.mayStandOn(landing)) {
        wearer.sendMessage(wearer.lock.leaveRefusal);
        return;
    }

    // Whatever they were at ends with it (Lost City's if_close and p_stopaction)
    const arrived = depart(wearer);
    wearer.interfaceState.closeAllSlots();
    wearer.interrupt('interaction');
    wearer.interaction.cancel();
    wearer.walkingQueue.clear();
    wearer.playSound(soundIds.teleport);
    wearer.playAnimation(animationIds.teleport);
    wearer.playGraphics({ id: gfxIds.teleport, delay: 0, height: TELEPORT_GRAPHIC_HEIGHT });
    wearer.delayManager.scriptDelay(ARRIVE_AT - 1).catch(() => undefined);
    await schedule(ARRIVE_AT);
    if (!isOnline(wearer)) {
        return;
    }
    if (isDying(wearer)) {
        // Killed on the way, by what asks nobody (poison waits until they have landed): the death takes them, ring and all
        arrived();
        return;
    }
    const landed = landByTeleport(wearer, landing);
    arrived();
    wearer.playAnimation(animationIds.reset);
    if (!landed) {
        return;
    }
    wearer.equipment.remove(wearer.equipment.items.findIndex(item => item?.itemId === gameId(RING_OF_LIFE)));
    wearer.equipmentChanged();
    wearer.sendMessage('Your Ring of Life saves you and is destroyed in the process.');
};

const struck: combatHitActionHandler = ({ hit, target }) => {
    const wearer = target as Player;
    if (hit.kind !== 'poison' && needsSaving(wearer)) {
        // Not waited for: the hit that called this has its own end to come to
        void save(wearer);
    }
};

export default {
    pluginId: 'rs:ring_of_life',
    // After everything else a hit sets off: Redemption may have healed them, and a fight they turned to is left
    hooks: [{ type: 'combat_hit', targets: 'player', priority: -100, handler: struck }],
} satisfies ContentPlugin;
