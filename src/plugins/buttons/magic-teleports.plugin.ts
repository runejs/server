import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ButtonAction, ButtonActionHook } from '@engine/action/pipe/button.action';
import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import { type SkillTurn, skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem, findQuest, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isPlayer } from '@engine/world/actor/util';
import { animationIds } from '@engine/world/config/animation-ids';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { landingAround } from '@engine/world/map/landing';
import { Position } from '@engine/world/position';
import { wildernessLevel } from '@plugins/combat/core/areas';
import { stillInTheFight } from '@plugins/combat/core/combat-state';
import { depart, onDeparture } from '@plugins/combat/core/departure';
import { type CombatSpell, canCast, consumeRunes, runesSpent } from '@plugins/combat/core/spells';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { breakFragile, breakRum, landByTeleport } from '@plugins/items/teleports/crossing';
import { knowsArdougneTeleport } from '@plugins/quests/plague-city/scroll';
import { knowsWatchtowerTeleport } from '@plugins/quests/watchtower/stages';
import { houseOf } from '@plugins/skills/construction/owned-house';
import { arriveHome } from '@plugins/skills/construction/visits';
import { serverConfig } from '@server/game/game-server';

export enum Teleports {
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
 * Where each spell lands: anywhere within `radius` of the centre that one can walk straight to it from. The centres are Lost
 * City 377's (magic_spells.dbrow), with the radius of its teleport.rs2, and over 450 landings in OSRS recordings fill those very
 * squares; they put Ardougne's a tile further north, and the home teleport's landings within one tile.
 *
 * UNVERIFIED (MR-21): Trollheim's and Ape Atoll's centres, which are read from nine and three recorded landings and may be a
 * tile off to the east or west. More landings would settle them.
 */
const LANDINGS: Partial<Record<Teleports, { centre: Position; radius: number }>> = {
    [Teleports.Home]: { centre: new Position(3221, 3218), radius: 1 },
    [Teleports.Varrock]: { centre: new Position(3213, 3424), radius: 2 },
    [Teleports.Lumbridge]: { centre: new Position(3221, 3218), radius: 2 },
    [Teleports.Falador]: { centre: new Position(2965, 3378), radius: 2 },
    [Teleports.Camelot]: { centre: new Position(2757, 3478), radius: 2 },
    [Teleports.Ardougne]: { centre: new Position(2661, 3302), radius: 2 },
    [Teleports.Watchtower]: { centre: new Position(2933, 4713, 2), radius: 2 },
    [Teleports.Trollheim]: { centre: new Position(2890, 3679), radius: 2 },
    [Teleports.Ape_atoll]: { centre: new Position(2796, 2798, 1), radius: 2 },
};

/** A tile for this landing of a spell, or a tablet of it. The house has none: it has its own way in. */
export const landingOf = (spell: Teleports): Position => {
    const landing = LANDINGS[spell];
    if (!landing) {
        throw new Error(`Teleport ${spell} has no landing.`);
    }
    return landingAround(landing.centre, landing.radius, activeWorld.globalInstance);
};

/** The Magic level each spell needs (Lost City 377's magic_spells.dbrow and the 435 spellbook). */
const TeleportLevel: Record<number, number> = {
    [Teleports.Varrock]: 25,
    [Teleports.Lumbridge]: 31,
    [Teleports.Falador]: 37,
    [Teleports.House]: 40,
    [Teleports.Camelot]: 45,
    [Teleports.Ardougne]: 51,
    [Teleports.Watchtower]: 58,
    [Teleports.Trollheim]: 61,
    [Teleports.Ape_atoll]: 64,
};

interface QuestLock {
    quest: string;
    refusal: string;
    /** Its landing has no way out on foot yet, so it is locked even while its quest is not built. */
    strands?: boolean;
}

/**
 * The quests that teach a spell, and the refusal before then (Lost City 377's teleport.rs2, and the RuneScape wiki for
 * Trollheim's and Ape Atoll's). A lock applies once its quest is registered on the server; before that it would take the
 * spell away for good, so the spell is open to any who have the level and the runes. A quest built under another id than the
 * one here must change it here too.
 *
 * UNVERIFIED (MF-30): Trollheim's and Ape Atoll's refusals are Lost City's sentence for the other two; their quests are
 * sourced, their words are not. A 2006 video would settle them.
 */
const TeleportQuest: Record<number, QuestLock> = {
    [Teleports.Ardougne]: { quest: 'rs:plague_city', refusal: 'You must have completed Plague City to use this spell.' },
    [Teleports.Watchtower]: {
        quest: 'rs:watch_tower',
        refusal: 'You must have completed Watch Tower to use this spell.',
    },
    [Teleports.Trollheim]: { quest: 'rs:eadgars_ruse', refusal: "You must have completed Eadgar's Ruse to use this spell." },
    [Teleports.Ape_atoll]: {
        quest: 'rs:recipe_for_disaster_awowogei',
        refusal: 'You must have completed Recipe for Disaster to use this spell.',
        strands: true,
    },
};

/** Whether a quest keeps the place a spell goes to from the player, by the spell or by its tablet. */
export const teleportQuestLocked = (player: Player, spell: Teleports): boolean => {
    const lock = TeleportQuest[spell];
    if (!lock || (!lock.strands && !findQuest(lock.quest))) {
        return false;
    }
    return !questStageReached(questProgressOf(player, lock.quest), 'complete');
};

/** Two scrolls teach the spell itself, Edmond's once Plague City is done and the wizard's once Watch Tower is; tablets and portals want the quest alone. Lost City's words, slip and all. */
const NOT_LEARNT = "You havn't learnt how to cast this spell yet.";
const LEARNT_BY_SCROLL: Partial<Record<number, (player: Player) => boolean>> = {
    [Teleports.Ardougne]: knowsArdougneTeleport,
    [Teleports.Watchtower]: knowsWatchtowerTeleport,
};

/** Why a quest keeps the spell from the player, or undefined when none does. */
const questRefusal = (player: Player, spell: Teleports): string | undefined => {
    if (teleportQuestLocked(player, spell)) {
        return TeleportQuest[spell].refusal;
    }
    const isLearnt = LEARNT_BY_SCROLL[spell]?.(player) ?? true;
    return isLearnt ? undefined : NOT_LEARNT;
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
 * The spell as combat's rune check reads one: its level and its runes by key, so a staff, battlestaff or mystic staff
 * pays its element as for any spell (spells.ts), and a missing rune is named. Ape Atoll's banana is not a rune: it is
 * checked on its own.
 */
const asSpell = (spell: Teleports): CombatSpell =>
    ({
        key: `teleport:${spell}`,
        name: `teleport:${spell}`,
        button: spell,
        level: TeleportLevel[spell],
        runes: Object.fromEntries(
            Object.entries(MagicCosts[spell])
                .filter(([itemId]) => Number(itemId) !== gameId('rs:banana'))
                .map(([itemId, amount]) => [findItem(Number(itemId))!.key, amount]),
        ),
        experience: 0,
        graphics: { impact: -1 },
    }) as CombatSpell;

/** A teleport as it is put into a tablet: what it asks for, and its experience. */
export const teleportForTablet = (spell: Teleports): { cast: CombatSpell; experience: number } => ({
    cast: asSpell(spell),
    experience: TeleportXP[spell],
});

const BANANA_TELEPORTS: number[] = [Teleports.Ape_atoll];

/**
 * The ticks from a teleport spell's animation to the arrival, as OSRS records them on its ordinary worlds: three for every
 * spell to a place (some 400 casts, to 40 places), as Lost City 377's p_delay(2) has it, and four into the player's own
 * house (92 casts).
 */
const ARRIVE_AT = 3;
const ARRIVE_HOUSE_AT = 4;

/**
 * The home teleport's stages, by the tick after the click each shows on, and the tick the player leaves: the ten complete
 * casts recorded are alike to the tick. Until then a player who walks off or starts something else interrupts it.
 */
const HOME_TELEPORT_STAGES: { at: number; animation: number; graphic?: number; height?: number; sound?: number }[] = [
    { at: 1, animation: animationIds.homeTeleportDraw, graphic: gfxIds.homeTeleportDraw, sound: soundIds.homeTeleportDraw },
    { at: 7, animation: animationIds.homeTeleportSit, sound: soundIds.homeTeleportSit },
    {
        at: 13,
        animation: animationIds.homeTeleportPullOutAndReadBook,
        graphic: gfxIds.homeTeleportPullOutBook,
        sound: soundIds.homeTeleportPullOutBook,
    },
    {
        at: 17,
        animation: animationIds.homeTeleportReadBookAndGlowCircle,
        graphic: gfxIds.homeTeleportCircleGlow,
        height: -10,
        sound: soundIds.homeTeleportCircleGlowAndTeleport,
    },
    { at: 21, animation: animationIds.homeTeleport, graphic: gfxIds.homeTeleport },
];
const HOME_TELEPORT_TICKS = 24;
/** Its sounds are heard this many tiles around (45 of 45 recorded in OSRS). */
// UNVERIFIED (MT-60): that others heard them in 2006. OSRS made the sounds of teleports carry at some time since. A film with the
// game's sound, of somebody else going home beside its player, would settle it.
const HOME_TELEPORT_SOUND_RADIUS = 4;

const insufficient = 'You do not have enough runes to cast this spell.';
const homeTeleporting = new WeakSet<Player>();

/**
 * The home teleport recharges for 30 minutes (the RuneScape wiki's Lumbridge Home Teleport, until 28 March 2011),
 * kept with the player over logout; the wait is told in whole minutes, rounded up. The line is on film, 3 March 2007 (azPOMX71EV4, 1:50), and
 * in OSRS (3275 t878, t15580).
 *
 * UNVERIFIED (FL-1): what is said with a single minute left. A film or a recording of it would settle it.
 */
const HOME_TELEPORT_RECHARGE_MS = 30 * 60 * 1000;
const HOME_TELEPORT_CAST_AT = 'home_teleport_cast_at';

const homeTeleportRecharging = (player: Player): boolean => {
    const castAt = player.savedMetadata[HOME_TELEPORT_CAST_AT] as number | undefined;
    const left = castAt === undefined ? 0 : castAt + HOME_TELEPORT_RECHARGE_MS - Date.now();
    if (left <= 0) {
        return false;
    }
    const minutes = Math.ceil(left / 60_000);
    player.sendMessage(`You need to wait another ${minutes} minute${minutes === 1 ? '' : 's'} to cast this spell.`);
    return true;
};

/**
 * The deepest Wilderness level a teleport spell is cast from (2004scape's teleport.rs2, as the game had it).
 */
const SPELL_TELEPORT_WILDERNESS_LIMIT = 20;

/**
 * Whether the player stands too deep in the Wilderness to teleport by spell, telling them so in the game's words.
 */
export const tooDeepInTheWilderness = (player: Player): boolean => {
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
 * UNVERIFIED (MR-18): that a hit of 0 breaks it too, that poison does not, and that nothing is said; the wiki has only
 * "interrupted at any time by combat". A film of an attack during the cast would settle them.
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
    // A click while held, or while the spell is being cast, is dropped
    if (player.delayManager.isDelayed() || homeTeleporting.has(player)) {
        return;
    }
    const landing = landingOf(Teleports.Home);
    if (teleportBlocked(player) || tooDeepInTheWilderness(player) || homeTeleportRecharging(player) || heldHere(player, landing)) {
        return;
    }
    // "This teleport cannot be used to evade combat" (Jagex, on its release), nor within ten seconds of it (RuneScape wiki)
    // UNVERIFIED (MR-20): what the game says to it, so nothing is said. A film of a refusal would settle it
    if (stillInTheFight(player)) {
        return;
    }

    homeTeleporting.add(player);
    // An attack that lands breaks the cast, as any of the player's own actions do
    const attacked = new Promise<never>((_, reject) => homeTeleportBreakers.set(player, () => reject(new Error('attacked'))));
    attacked.catch(() => undefined);
    const wait = (ticks: number): Promise<void> => Promise.race([player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK }), attacked]);
    let replaced = false;
    const unwatch = onDeparture(player, () => {
        replaced = true;
        homeTeleportBreakers.get(player)?.();
    });
    const stand = () => {
        player.stopAnimation();
        player.stopGraphics();
    };
    try {
        stand();
        // Counted from the tick the click is played in, as the queue counts a wait asked by a click
        let tick = 0;
        for (const stage of HOME_TELEPORT_STAGES) {
            if (stage.at > tick) {
                await wait(stage.at - tick);
                tick = stage.at;
            }
            player.playAnimation(stage.animation);
            if (stage.graphic !== undefined) {
                player.playGraphics({ id: stage.graphic, delay: 0, height: stage.height ?? 0 });
            }
            if (stage.sound !== undefined) {
                activeWorld.playLocationSound(
                    player.position,
                    player.instance.instanceId,
                    stage.sound,
                    1,
                    HOME_TELEPORT_SOUND_RADIUS,
                    HOME_TELEPORT_SOUND_RADIUS,
                );
            }
        }
        await wait(HOME_TELEPORT_TICKS - tick);
    } catch {
        // Another teleport cast over it goes on with its own animation
        if (!replaced) {
            stand();
        }
        return;
    } finally {
        unwatch();
        homeTeleporting.delete(player);
        homeTeleportBreakers.delete(player);
    }

    landByTeleport(player, landing);
    stand();
    player.savedMetadata[HOME_TELEPORT_CAST_AT] = Date.now();
};

/** Whether anything keeps the player from teleporting to a tile, telling them so: a Tele Block, the deep Wilderness, an encounter. */
export const keptFromTeleporting = (player: Player, landing: Position): boolean =>
    teleportBlocked(player) || tooDeepInTheWilderness(player) || heldHere(player, landing);

/** What a skill's turn tells of a teleport spell about to be cast. */
export const teleportTurn = (player: Player, spell: CombatSpell): SkillTurn['teleport'] => ({
    runes: [...runesSpent(player, spell)].map(([itemId, amount]) => ({ itemId, amount })),
});

/** How a teleport looks and sounds, and the ticks from its animation to the arrival. */
export interface TeleportLook {
    animation: number;
    graphic: { id: number; height: number };
    sound: (player: Player) => void;
    arriveAt: number;
}

/**
 * Takes the player off by magic: what they were doing ends, no blow lands on them on the way, and they are held until they
 * arrive. `beforeArrival` is waited for between the two. False when they never got away (they logged out).
 */
export const leaveByTeleport = async (player: Player, look: TeleportLook, beforeArrival?: () => Promise<void>): Promise<boolean> => {
    // First, so that a home teleport this one replaces leaves the new cast's animation alone
    const arrived = depart(player);
    // Lost City's p_stopaction: what the player was doing ends with the cast
    player.interrupt('interaction');
    player.walkingQueue.clear();
    player.playAnimation(look.animation);
    look.sound(player);
    player.playGraphics({ ...look.graphic, delay: 0 });
    try {
        // Counted from the tick the click is played in, in which the animation shows
        await player.delayManager.scriptDelay(look.arriveAt - 1);
        await beforeArrival?.();
    } catch {
        return false;
    } finally {
        arrived();
    }
    player.playAnimation(animationIds.reset);
    return true;
};

export const STANDARD_LOOK: TeleportLook = {
    animation: animationIds.teleport,
    graphic: { id: gfxIds.teleport, height: 92 },
    // UNVERIFIED (MT-65): that the caster alone hears it, see spell-teleport.ts
    sound: player => player.outgoingPackets.playSound(soundIds.teleport),
    arriveAt: ARRIVE_AT,
};

/**
 * Said to a player without a house, before anything is spent on getting there.
 *
 * UNVERIFIED (MF-111): 2009scape's words. A film of 2006-07 would settle them.
 */
export const NO_HOUSE = 'You must have a house to teleport to before attempting that.';

/**
 * Casts a teleport spell: the runes go and the experience comes, the player is held for the cast, then arrives.
 */
const castTeleport = async (player: Player, spell: Teleports): Promise<void> => {
    // Dropped without a word, as any click of a player who is held (Lost City's p_finduid)
    if (player.delayManager.isDelayed()) {
        return;
    }
    // Whether or not the spell is then refused (its if_close comes first)
    player.interfaceState.closeAllSlots();
    // A Tele Block, or the deep Wilderness, stops the spell before the runes go
    if (teleportBlocked(player) || tooDeepInTheWilderness(player)) {
        return;
    }

    // An encounter the player may not leave refuses the spell before the runes go
    const landing = spell === Teleports.House ? null : landingOf(spell);
    if (landing && heldHere(player, landing)) {
        return;
    }
    if (!landing && player.lock.confined) {
        player.sendMessage(player.lock.leaveRefusal);
        return;
    }
    if (!landing && !houseOf(player)) {
        player.sendMessage(NO_HOUSE);
        return;
    }

    if (!serverConfig.bypassTeleportRequirements) {
        // Lost City's order: the level, the runes, then the spell's own locks
        const asCast = asSpell(spell);
        if (!canCast(player, asCast)) {
            return;
        }
        if (BANANA_TELEPORTS.includes(spell) && !player.inventory.has(gameId('rs:banana'))) {
            player.sendMessage(insufficient);
            return;
        }
        const refusal = questRefusal(player, spell);
        if (refusal) {
            player.sendMessage(refusal);
            return;
        }
        if (skillTurnTaken(player, { work: 'spells', teleport: landing ? teleportTurn(player, asCast) : undefined })) {
            return;
        }
        consumeRunes(player, asCast);
        if (BANANA_TELEPORTS.includes(spell)) {
            player.removeFirstItem(gameId('rs:banana'));
        }
    }

    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.skills.addExp(Skill.MAGIC, TeleportXP[spell]);
    const intoTheHouse = async () => {
        // The tick before the house is there (OSRS recording 1653)
        breakRum(player);
        breakFragile(player);
        await player.delayManager.scriptDelay(ARRIVE_HOUSE_AT - ARRIVE_AT - 1);
    };
    if (!(await leaveByTeleport(player, STANDARD_LOOK, landing ? undefined : intoTheHouse))) {
        return;
    }

    if (!landing) {
        arriveHome(player, false);
        return;
    }

    landByTeleport(player, landing);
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
