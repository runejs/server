import { findItem, gameId } from '@engine/config/config-handler';
import { type EquipmentSlot, equipmentIndices } from '@engine/config/item-config';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { timerTicks } from '@engine/world/actor/player/timer';
import { areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import * as data from '../../../data/config/desert-heat.json';

/**
 * The heat of the Kharidian Desert (data/config/desert-heat.json): every 150 ticks or so, less in armour and more in desert
 * clothes, a player out in it drinks from a waterskin, or without one is hurt by thirst, and the open water they carry dries
 * up. In a town nothing happens. It waits for a window or a talk to be over, as the game's timers do.
 *
 * Not here: choc-ices, which OSRS has a thirsty player eat after the waterskins; what it says then is not known.
 */

export const DESERT = data.desert;

export const inDesert = (position: Position): boolean => data.desert.some(area => areaContains(area, position));

const inTown = (position: Position): boolean => data.towns.some(area => areaContains(area, position));

const DRINK_ANIMATION = 829;
const DRINK_SOUND = 'rs:sound/liquid';
const MOST_DAMAGE = 10;

const cooling = new Map<number, number>(Object.entries(data.cooling).map(([key, ticks]) => [gameId(key), ticks]));
const metalBoots = new Set<number>(data.metalBoots.items.map(gameId));
const notArmour = new Set<number>(data.notArmour.map(gameId));
const alsoArmour = new Set<number>(data.alsoArmour.map(gameId));
/** The most a cloth robe or hood turns a blade. */
const CLOTH = 2;

/**
 * Armour, by what it does: it turns a blade and does nothing for magic, and more than cloth does unless it hinders magic
 * (leather). Gloves of any kind are, vambraces are not. All 147 pieces in Lost City 377's armour_* categories come out so, the two
 * its bonuses miss named in the data.
 */
export const isArmour = (slot: EquipmentSlot, itemId: number): boolean => {
    if (notArmour.has(itemId) || alsoArmour.has(itemId)) {
        return alsoArmour.has(itemId);
    }
    const { offensiveBonuses, defensiveBonuses } = findItem(itemId)?.equipmentData ?? {};
    const slash = defensiveBonuses?.slash ?? 0;
    const magic = offensiveBonuses?.magic ?? 0;
    return slash > 0 && (slot === 'hands' || magic < 0 || (magic === 0 && slash > CLOTH));
};

/** The ticks until the heat next tells on the player, by what they wear now. */
export const heatInterval = (player: Player): number => {
    const worn = (slot: EquipmentSlot) => player.equipment.items[equipmentIndices[slot]]?.itemId;
    let ticks = data.ticks;
    for (const [slot, less] of Object.entries(data.armour)) {
        const itemId = worn(slot as EquipmentSlot);
        if (itemId !== undefined && isArmour(slot as EquipmentSlot, itemId)) {
            ticks -= less;
        }
    }
    const boots = worn('feet');
    if (boots !== undefined && metalBoots.has(boots)) {
        ticks -= data.metalBoots.ticks;
    }
    for (const item of player.equipment.items) {
        ticks += (item && cooling.get(item.itemId)) || 0;
    }
    return ticks;
};

/** One of an item carried becomes another, where it lies. */
const become = (player: Player, from: string, to: string): boolean => {
    const slot = player.inventory.findIndex(gameId(from));
    if (slot === -1) {
        return false;
    }
    player.inventory.set(slot, { itemId: gameId(to), amount: 1 });
    return true;
};

const beat = (player: Player): void => {
    for (const { full, empty, vessel } of data.evaporates) {
        if (become(player, full, empty)) {
            player.sendMessage(`The water in your ${vessel} evaporates in the desert heat.`);
        }
    }
    // The emptiest waterskin with a drink left in it
    if (data.waterskins.some((skin, drinks) => drinks > 0 && become(player, skin, data.waterskins[drinks - 1]))) {
        player.sendMessage('You take a drink of water.');
        player.playAnimation(DRINK_ANIMATION);
        player.playSound(DRINK_SOUND);
        return;
    }
    player.sendMessage(
        player.inventory.has(gameId(data.waterskins[0]))
            ? 'Perhaps you should fill up one of your empty waterskins.'
            : 'You should get a waterskin for any travelling in the desert.',
    );
    player.sendMessage("You start dying of thirst while you're in the desert.");
    dealDamage(player, { damage: randomBetween(1, MOST_DAMAGE), delay: 1 });
};

/** The spell in the desert each player is on: leaving ends it, and coming back starts the wait afresh. */
const spells = new WeakMap<Player, symbol>();

export const enterDesert = async (player: Player): Promise<void> => {
    if (spells.has(player)) {
        return;
    }
    const spell = Symbol('desert');
    spells.set(player, spell);
    try {
        for (;;) {
            await timerTicks(player, heatInterval(player), 'waits');
            // A player a script holds is left alone until it lets go of them, as the game's timers have it
            while (player.lock.has('cutscene')) {
                await timerTicks(player, 1, 'waits');
            }
            if (spells.get(player) !== spell) {
                return;
            }
            if (!inTown(player.position) && !isDying(player)) {
                beat(player);
            }
        }
    } catch {
        // Logged out: the wait starts afresh at the next login
        spells.delete(player);
    }
};

export const leaveDesert = (player: Player): void => {
    if (spells.delete(player)) {
        player.sendMessage('Desert effect is now over.');
    }
};
