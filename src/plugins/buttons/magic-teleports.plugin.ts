import type { ButtonAction, ButtonActionHook } from '@engine/action/pipe/button.action';
import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isPlayer } from '@engine/world/actor/util';
import { animationIds } from '@engine/world/config/animation-ids';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import type { TravelLocation } from '@engine/world/config/travel-locations';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { wildernessLevel } from '@plugins/combat/core/areas';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { openHouse } from '@plugins/skills/construction/house';
import { serverConfig } from '@server/game/game-server';

enum Teleports {
    Home = 591,
    House = 581,
    Varrock = 12,
    Lumbridge = 15,
    Falador = 18,
    Camelot = 22,
    Ardougne = 388,
    Watchtower = 389,
    Trollheim = 492,
    Ape_atoll = 569,
}

/**
 * Keeps track of the cost of performing basic teleport spells.
 *
 * As of 2024-09-02 the magic system isn't fully implemented, so there isn't
 * really a centralized location for storing and processing spell costs.
 * Defining it here is the alternative.
 *
 * If needed, it can be exported, but it's not exported in order to keep this
 * plugin self-contained.
 */
const MagicCosts: Record<number, MagicCost> = {
    [Teleports.Varrock]: {
        [gameId('rs:air_rune')]: 3,
        [gameId('rs:law_rune')]: 1,
        [gameId('rs:fire_rune')]: 1,
    },
    [Teleports.Lumbridge]: {
        [gameId('rs:air_rune')]: 3,
        [gameId('rs:law_rune')]: 1,
        [gameId('rs:earth_rune')]: 1,
    },
    [Teleports.Falador]: {
        [gameId('rs:air_rune')]: 3,
        [gameId('rs:law_rune')]: 1,
        [gameId('rs:water_rune')]: 1,
    },
    [Teleports.House]: {
        [gameId('rs:air_rune')]: 1,
        [gameId('rs:law_rune')]: 1,
        [gameId('rs:earth_rune')]: 1,
    },
    [Teleports.Camelot]: {
        [gameId('rs:air_rune')]: 5,
        [gameId('rs:law_rune')]: 1,
    },
    [Teleports.Ardougne]: {
        [gameId('rs:water_rune')]: 2,
        [gameId('rs:law_rune')]: 2,
    },
    [Teleports.Watchtower]: {
        [gameId('rs:law_rune')]: 2,
        [gameId('rs:earth_rune')]: 2,
    },
    [Teleports.Trollheim]: {
        [gameId('rs:law_rune')]: 2,
        [gameId('rs:fire_rune')]: 2,
    },
    [Teleports.Ape_atoll]: {
        [gameId('rs:fire_rune')]: 2,
        [gameId('rs:law_rune')]: 2,
        [gameId('rs:water_rune')]: 2,
        [gameId('rs:banana')]: 1,
    },
};

/**
 * Mapping of the various teleport locations. Some are usable directly from
 * the `activeWorld.travelLocations` lookups, but others are not.
 */
const TeleportLocations: Record<number, Position> = {
    [Teleports.Home]: new Position(3218, 3218),
    [Teleports.Varrock]: new Position(3212, 3424),
    [Teleports.Lumbridge]: new Position(3224, 3218),
    [Teleports.Falador]: new Position(2965, 3380),
    [Teleports.Camelot]: new Position(2757, 3478),
    [Teleports.Ardougne]: new Position(2662, 3307),
    [Teleports.Watchtower]: new Position(2934, 4714, 2),
    [Teleports.Trollheim]: (activeWorld.travelLocations.find('Trollheim') as TravelLocation).position,
    [Teleports.Ape_atoll]: new Position(2798, 2798, 1),
};

const TeleportXP: Record<number, number> = {
    [Teleports.Varrock]: 35,
    [Teleports.Lumbridge]: 41,
    [Teleports.Falador]: 48,
    [Teleports.House]: 30,
    [Teleports.Camelot]: 55.5,
    [Teleports.Ardougne]: 61,
    [Teleports.Watchtower]: 68,
    [Teleports.Trollheim]: 68,
    [Teleports.Ape_atoll]: 74,
};

const buttonIds: number[] = [
    Teleports.Home,
    Teleports.Varrock,
    Teleports.Lumbridge,
    Teleports.Falador,
    Teleports.House,
    Teleports.Camelot,
    Teleports.Ardougne,
    Teleports.Watchtower,
    Teleports.Trollheim,
    Teleports.Ape_atoll,
];

type MagicCost = Record<number, number>;

/**
 * Determines if the player currently has infinite quantities of a resource,
 * such as a fire staff for fire runes.
 *
 * @param resource The item ID for the resource, such as a fire rune.
 */
function hasInfinite(player: Player, resource: number): boolean {
    switch (resource) {
        case gameId('rs:air_rune'): {
            if (player.equipment.has(gameId('rs:staff_of_air'))) {
                return true;
            }
            break;
        }
        case gameId('rs:fire_rune'): {
            if (player.equipment.has(gameId('rs:staff_of_fire'))) {
                return true;
            }
            break;
        }
        case gameId('rs:water_rune'): {
            if (player.equipment.has(gameId('rs:staff_of_water'))) {
                return true;
            }
            break;
        }
        case gameId('rs:earth_rune'): {
            if (player.equipment.has(gameId('rs:staff_of_earth'))) {
                return true;
            }
            break;
        }
    }

    return false;
}

/**
 * Deducts the cost of the spell from the player's inventory.
 *
 * @returns `false` if the player lacks the required runes
 */
function expenseMagic(player: Player, cost: MagicCost): boolean {
    if (!cost) return true;

    const indexesToUpdate: number[] = [];
    const itemsToUpdate: Record<number, Item> = [];

    for (const requiredItemId in cost) {
        const itemId: number = Number(requiredItemId);
        if (hasInfinite(player, itemId)) {
            continue;
        }

        const itemIndex: number = player.inventory.findIndex(itemId);
        if (itemIndex < 0) {
            return false;
        }

        const newItem: Item = {
            amount: player.inventory.amount(itemId) - cost[requiredItemId],
            itemId: itemId,
        };

        if (newItem.amount < 0) {
            return false;
        }

        itemsToUpdate[itemIndex] = newItem;
        indexesToUpdate.push(itemIndex);
    }

    for (let i = 0; i < indexesToUpdate.length; i++) {
        if (itemsToUpdate[indexesToUpdate[i]].amount === 0) {
            player.inventory.remove(indexesToUpdate[i]);
        } else {
            player.inventory.set(indexesToUpdate[i], itemsToUpdate[indexesToUpdate[i]]);
        }
    }

    return true;
}

/**
 * A teleport spell holds the player for this many ticks before they arrive.
 */
/** Karamjan rum, broken by a teleport's landing. */
const KARAMJAN_RUM = 'rs:karamjan_rum';
const TELEPORT_TICKS = 3;

/**
 * The home teleport's stages, by the tick each begins on, and the tick the player leaves. Until then a player
 * who walks off or starts something else interrupts it.
 */
const HOME_TELEPORT_STAGES: { at: number; animation: number; graphic: number; sound?: number }[] = [
    { at: 0, animation: animationIds.homeTeleportDraw, graphic: gfxIds.homeTeleportDraw, sound: soundIds.homeTeleportDraw },
    { at: 7, animation: animationIds.homeTeleportSit, graphic: gfxIds.homeTeleportFullDrawnCircle, sound: soundIds.homeTeleportSit },
    {
        at: 12,
        animation: animationIds.homeTeleportPullOutAndReadBook,
        graphic: gfxIds.homeTeleportPullOutBook,
        sound: soundIds.homeTeleportPullOutBook,
    },
    {
        at: 16,
        animation: animationIds.homeTeleportReadBookAndGlowCircle,
        graphic: gfxIds.homeTeleportCircleGlow,
        sound: soundIds.homeTeleportCircleGlowAndTeleport,
    },
    { at: 20, animation: animationIds.homeTeleport, graphic: gfxIds.homeTeleport },
];
const HOME_TELEPORT_TICKS = 22;

const insufficient = 'You do not have enough runes to cast this spell.';
const alreadyTeleporting = 'You are already teleporting.';

const homeTeleporting = new WeakSet<Player>();

/**
 * The deepest Wilderness level a teleport spell is cast from (2004scape's teleport.rs2, as the game had it).
 */
const SPELL_TELEPORT_WILDERNESS_LIMIT = 20;

/**
 * Whether the player stands too deep in the Wilderness to teleport by spell, telling them so in the game's words.
 */
const tooDeepInTheWilderness = (player: Player): boolean => {
    if (wildernessLevel(player.position) <= SPELL_TELEPORT_WILDERNESS_LIMIT) {
        return false;
    }
    player.sendMessage('A mysterious force blocks your teleport spell!');
    player.sendMessage("You can't use this teleport after level 20 wilderness.");
    return true;
};

/**
 * Whether an encounter keeps the player from going to a tile, telling them so when it does.
 */
const heldHere = (player: Player, destination: Position): boolean => {
    if (player.lock.mayStandOn(destination)) {
        return false;
    }
    player.sendMessage(player.lock.leaveRefusal);
    return true;
};

/** Breaks a home teleport being cast, by the player casting it. */
const homeTeleportBreakers = new Map<Player, () => void>();

/**
 * Someone's attack landing on a player casting the home teleport breaks it. A hit with no one behind it (poison)
 * does not: the cast is broken by being attacked, as by the player's own actions.
 */
const attackedWhileHomeTeleporting: combatHitActionHandler = ({ source, target }) => {
    if (source && isPlayer(target)) {
        homeTeleportBreakers.get(target)?.();
    }
};

/**
 * Casts the home teleport spell (not their player owned home).
 */
const homeTeleport = async (player: Player): Promise<void> => {
    if (teleportBlocked(player) || tooDeepInTheWilderness(player) || heldHere(player, TeleportLocations[Teleports.Home])) {
        return;
    }
    if (homeTeleporting.has(player)) {
        player.sendMessage(alreadyTeleporting);
        return;
    }

    homeTeleporting.add(player);
    // An attack that lands breaks the cast, as any of the player's own actions do
    const attacked = new Promise<never>((_, reject) => homeTeleportBreakers.set(player, () => reject(new Error('attacked'))));
    attacked.catch(() => undefined);
    const wait = (ticks: number): Promise<void> => Promise.race([player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK }), attacked]);
    try {
        let tick = 0;
        for (const stage of HOME_TELEPORT_STAGES) {
            if (stage.at > tick) {
                await wait(stage.at - tick);
                tick = stage.at;
            }
            player.playAnimation(stage.animation);
            player.playGraphics({ id: stage.graphic, delay: 0, height: 0 });
            if (stage.sound !== undefined) {
                player.outgoingPackets.playSound(stage.sound);
            }
        }
        await wait(HOME_TELEPORT_TICKS - tick);
    } catch {
        player.stopAnimation();
        return;
    } finally {
        homeTeleporting.delete(player);
        homeTeleportBreakers.delete(player);
    }

    player.teleport(TeleportLocations[Teleports.Home]);
};

/**
 * Casts a teleport spell: the runes go, the player is held for the cast, then arrives with the experience.
 */
const castTeleport = async (player: Player, spell: Teleports): Promise<void> => {
    // A Tele Block, or the deep Wilderness, stops the spell before the runes go
    if (teleportBlocked(player) || tooDeepInTheWilderness(player)) {
        return;
    }
    if (player.delayManager.isDelayed()) {
        player.sendMessage(alreadyTeleporting);
        return;
    }

    // An encounter the player may not leave refuses the spell before the runes go
    if (spell !== Teleports.House && heldHere(player, TeleportLocations[spell])) {
        return;
    }
    if (spell === Teleports.House && player.lock.has('encounter')) {
        player.sendMessage(player.lock.leaveRefusal);
        return;
    }

    if (!serverConfig.bypassTeleportRequirements && !expenseMagic(player, MagicCosts[spell])) {
        player.sendMessage(insufficient);
        return;
    }

    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.playAnimation(animationIds.teleport);
    player.outgoingPackets.playSound(soundIds.teleport);
    player.playGraphics({ id: gfxIds.teleport, delay: 0, height: 100 });

    try {
        await player.delayManager.applyDelay(TELEPORT_TICKS);
    } catch {
        return;
    }

    player.playAnimation(animationIds.reset);

    if (spell === Teleports.House) {
        openHouse(player);
        return;
    }

    player.teleport(TeleportLocations[spell]);
    landedSafely(player);
    player.skills.addExp(Skill.MAGIC, TeleportXP[spell]);
};

/**
 * What a teleport spell's landing does to what the player carries, as 2004scape's and Lost City's p_telejump_safe:
 * Karamjan rum does not survive the crossing, which is why Pirate's Treasure has it smuggled off Karamja in a crate.
 */
const landedSafely = (player: Player): void => {
    const rum = player.inventory.findAll(gameId(KARAMJAN_RUM)).length;
    if (rum > 0) {
        for (let i = 0; i < rum; i++) {
            player.inventory.removeFirst(KARAMJAN_RUM);
        }
        player.sendMessage('Your Karamjan rum gets broken and spilled.');
    }
};

export default {
    pluginId: 'rs:magic_teleports',
    hooks: [
        {
            type: 'button',
            widgetId: 192,
            buttonIds: buttonIds,
            handler: ({ player, buttonId }: ButtonAction) =>
                buttonId === Teleports.Home ? homeTeleport(player) : castTeleport(player, buttonId as Teleports),
        } as ButtonActionHook,
        { type: 'combat_hit', targets: 'player', handler: attackedWhileHomeTeleporting },
    ],
};
