import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf, hitpointsOf, inCombat, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { huntTargets } from '@plugins/combat/core/hunt';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import { CREATURES, type CreatureKind, type PortalData, type Tile, tilesApart } from './data';
import { Defences } from './defences';

/** What a creature sees of the game it is in. */
export interface Battlefield {
    knight: Npc;
    defences: Defences;
    /** Everyone and everything that a burst near them hurts. */
    around(tile: Tile, reach: number): Actor[];
}

/** One creature, the portal it came from, and what it is at. */
export interface Creature {
    npc: Npc;
    kind: CreatureKind;
    /** 0 for the weakest look of its kind, to 4. */
    strength: number;
    portal: { data: PortalData; npc: Npc };
    /** Whether it is after the players, and not after the Void Knight. */
    huntsPlayers: boolean;
    /** Whom of them it goes for. */
    prey?: Player;
    /** The tick it may do its next thing in. */
    ready: number;
}

/** Between two of whatever each does, but for the ravager's now and then five (recorded, OSRS: 2,700 of 2,900). */
const BEAT = 4;
/** They go wherever on the island their business is. */
const ANYWHERE = 64;
/** How far one that hunts players sees them (recorded, OSRS: 103 of 117 turned to somebody within ten tiles, and mostly not to the nearest). */
const SEES_PLAYERS = 10;

const RAVAGER_ATTACK = 3915;
/** Recorded (OSRS, 249 leaps): the graphic where it was and where it comes out, the sound where it was; gone 1 to 15 tiles, half of them four or fewer. */
const SHIFTER_TELEPORT = { animation: 3904, graphic: 654, sound: 'rs:sound/quick_teleport' } as const;
const SPINNER_REPAIR = { animation: 3911, graphic: 658, sound: 'rs:sound/spinner_spin' } as const;
/** How far either is heard (recorded, OSRS). */
const HEARD_FROM = 5;
/** The burst of the weakest splatter, and one on for each strength. */
const FIRST_BURST = 649;
const SPLATTER_BURSTS = 3888;

/**
 * UNVERIFIED (PC-10): what a spinner gives a portal back, 13, which is recorded for one of 200 hitpoints in OSRS (once; 17 and 18 for those
 * of 250), and what a burst does, 5 to 24, the OSRS wiki's. Films of 2006 would settle them.
 */
const SPINNER_HEALS = 13;
const BURST_DAMAGE = [5, 24];
const SHIFTER_LEAP = 6;

const CHOICE = (Object.keys(CREATURES) as CreatureKind[]).flatMap(kind => Array<CreatureKind>(CREATURES[kind].weight).fill(kind));

/**
 * What comes out of a portal next: a kind by its share (Jagex's Mod Ash of OSRS, 18 February 2025), at any strength.
 *
 * UNVERIFIED (PC-9): the shares, and that every strength is as likely. Levels 3x to 100 stand side by side in one game on film
 * (j4m5qRoFyy8, 18 October 2006); a film with enough of them to count would settle it.
 *
 * Of the kinds with two looks a strength, those of the first are after players and those of the second after the Void Knight, and turn on a
 * player only when struck (recorded, OSRS 4014, 4028, 4029, 4041: torchers of the first look of the weakest strength shot 159 times at
 * players who had not struck them, those of the second not once). Defilers "have the ability to attack you (or the Void Knight) from far
 * away" (Jagex's guide).
 *
 * UNVERIFIED (PC-28): that it was so in 2006. The recordings are of 2026; the 435 has both looks of each strength. A film of a torcher beside a
 * player who leaves it alone would settle it.
 */
export const nextCreature = (): { kind: CreatureKind; strength: number; npc: string; huntsPlayers: boolean } => {
    const kind = CHOICE[randomBetween(0, CHOICE.length - 1)];
    const { npcs } = CREATURES[kind];
    const strength = randomBetween(0, npcs.length - 1);
    const looks = [npcs[strength]].flat();
    const look = randomBetween(0, looks.length - 1);
    return { kind, strength, npc: looks[look], huntsPlayers: looks.length > 1 && look === 0 };
};

const isHeard = ({ position, instance }: Npc, sound: `rs:sound/${string}`): void =>
    activeWorld.playLocationSound(position, instance.instanceId, sound, 1, HEARD_FROM, HEARD_FROM);

const fights = (creature: Creature, target: Actor): void => {
    const { npc } = creature;
    combatStateOf(npc).leash = { x: npc.position.x, y: npc.position.y, range: ANYWHERE };
    npc.haltRandomMovement();
    startCombat(npc, target, npcStrategy(npc));
};

/** Whether a player has its attention: it was struck by one, and fights them. */
const isBusy = ({ npc }: Creature): boolean => {
    const { target } = combatStateOf(npc);
    return target !== null && target !== undefined && isPlayer(target) && inCombat(npc);
};

/** Whom it is after: the Void Knight, or for one that hunts players one of those it sees, for as long as it does. */
const quarryOf = (creature: Creature, { knight }: Battlefield): Actor => {
    if (!creature.huntsPlayers) {
        return knight;
    }
    const seen = huntTargets(creature.npc, SEES_PLAYERS, { anyLevel: true });
    if (!creature.prey || !seen.includes(creature.prey)) {
        creature.prey = seen.length > 0 ? seen[randomBetween(0, seen.length - 1)] : undefined;
    }
    return creature.prey ?? knight;
};

/** Whether it is to pick where it goes: it is on no way, or somebody holds it up on the one it is on, and what it went to may have fallen. */
const choosesAnew = ({ walkingQueue }: Npc): boolean => !walkingQueue.moving() || walkingQueue.heldUp;

const tearsDown = (creature: Creature, field: Battlefield, tick: number): void => {
    const { npc } = creature;
    const [piece] = field.defences.standing(npc.position);
    if (!piece) {
        if (!combatStateOf(npc).target) {
            npc.resumeWandering();
        }
        return;
    }
    if (tilesApart(npc.position, piece) > 1) {
        if (choosesAnew(npc)) {
            npc.pathfinding.walkToReach(Defences.beside(piece), ANYWHERE, { ...piece, width: 1, length: 1 });
        }
        return;
    }
    npc.walkingQueue.clear();
    npc.face(new Position(piece.x, piece.y), false);
    npc.playAnimation(RAVAGER_ATTACK);
    field.defences.strike(piece);
    creature.ready = tick + BEAT;
};

/** Bursts: on what stands beside it, a tick after it goes. The Void Knight is not hurt by it. */
export const burst = async ({ npc, strength }: Creature, field: Battlefield): Promise<void> => {
    const place = npc.position.copy();
    npc.playGraphics({ id: FIRST_BURST + strength, delay: 0, height: 0 });
    await activeWorld.ticks(1);
    field.defences.strike(place, 1);
    for (const actor of field.around(place, 1)) {
        if (actor !== npc && actor !== field.knight && !isDying(actor)) {
            dealDamage(actor, { damage: randomBetween(BURST_DAMAGE[0], BURST_DAMAGE[1]) });
        }
    }
};

const goesToBurst = (creature: Creature, field: Battlefield): void => {
    const { npc } = creature;
    const [piece] = field.defences.standing(npc.position);
    if (piece && tilesApart(npc.position, piece) <= 1) {
        npc.playAnimation(SPLATTER_BURSTS);
        // Its death is what bursts it, as it is for one who kills it
        dealDamage(npc, { damage: hitpointsOf(npc) });
        return;
    }
    if (piece && choosesAnew(npc)) {
        npc.pathfinding.walkToReach(Defences.beside(piece), ANYWHERE, { ...piece, width: 1, length: 1 });
    }
};

const leaps = (creature: Creature, field: Battlefield, tick: number): void => {
    const { npc } = creature;
    const quarry = quarryOf(creature, field);
    if (tilesApart(npc.position, quarry.position) <= 1) {
        if (combatStateOf(npc).target !== quarry) {
            fights(creature, quarry);
        }
        return;
    }
    const { x, y } = npc.position;
    const nearer: Position[] = [];
    for (let dx = -SHIFTER_LEAP; dx <= SHIFTER_LEAP; dx++) {
        for (let dy = -SHIFTER_LEAP; dy <= SHIFTER_LEAP; dy++) {
            const tile = new Position(x + dx, y + dy);
            const gained = tilesApart(npc.position, quarry.position) - tilesApart(tile, quarry.position);
            if (gained > 0 && !tile.equals(quarry.position) && npc.pathfinding.tileFlags(tile.x, tile.y, 0) === 0) {
                nearer.push(tile);
            }
        }
    }
    if (nearer.length === 0) {
        return;
    }
    npc.instance.playGraphic(npc.position.copy(), SHIFTER_TELEPORT.graphic);
    isHeard(npc, SHIFTER_TELEPORT.sound);
    npc.teleport(nearer[randomBetween(0, nearer.length - 1)]);
    npc.instance.playGraphic(npc.position.copy(), SHIFTER_TELEPORT.graphic);
    npc.playAnimation(SHIFTER_TELEPORT.animation);
    creature.ready = tick + BEAT;
};

const mendsPortal = (creature: Creature, tick: number): void => {
    const { npc, portal } = creature;
    if (isDying(portal.npc) || hitpointsOf(portal.npc) >= maxHitpointsOf(portal.npc)) {
        return;
    }
    const middle = { x: portal.data.at.x + 1, y: portal.data.at.y + 1 };
    if (tilesApart(npc.position, middle) > 2) {
        if (choosesAnew(npc)) {
            npc.pathfinding.walkToReach((x, y) => tilesApart({ x, y }, middle) === 2, ANYWHERE);
        }
        return;
    }
    npc.face(new Position(middle.x, middle.y), false);
    npc.playAnimation(SPINNER_REPAIR.animation);
    npc.playGraphics({ id: SPINNER_REPAIR.graphic, delay: 0, height: 0 });
    isHeard(npc, SPINNER_REPAIR.sound);
    setHitpoints(portal.npc, Math.min(maxHitpointsOf(portal.npc), hitpointsOf(portal.npc) + SPINNER_HEALS));
    creature.ready = tick + BEAT;
};

/** A creature's turn, when nobody has its attention: Jagex's guide has what each is for. Brawlers hunt by themselves. */
export const act = (creature: Creature, field: Battlefield, tick: number): void => {
    const { npc, kind } = creature;
    if (!npc.exists || isDying(npc) || tick < creature.ready || isBusy(creature)) {
        return;
    }
    switch (kind) {
        case 'torcher':
        case 'defiler': {
            const quarry = quarryOf(creature, field);
            if (combatStateOf(npc).target !== quarry) {
                fights(creature, quarry);
            }
            break;
        }
        case 'ravager':
            tearsDown(creature, field, tick);
            break;
        case 'splatter':
            goesToBurst(creature, field);
            break;
        case 'shifter':
            leaps(creature, field, tick);
            break;
        case 'spinner':
            mendsPortal(creature, tick);
            break;
    }
};

/** How far a brawler strolls from its portal, and the rest until they find their business. */
export const strollsOf = (kind: CreatureKind): number => (kind === 'brawler' || kind === 'spinner' ? 4 : 0);
