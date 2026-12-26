import { findObject } from '@engine/config/config-handler';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { hitpointsOf, isDying, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { brightnessOf, lightsOn, putOut } from '@plugins/items/light-sources';
import * as data from '../../../../data/config/dark-places.json';

/**
 * The dark (data/config/dark-places.json): the client's black rectangles over the game view, thinner the more light one carries, and
 * none at all with the best (light-sources.ts). A torch shows 98 and a better light 97 (OSRS, captures 4053, 91 and 1858).
 *
 * One with no light at all cannot attack, and the insects come: a warning, and somewhat longer after it bites that do not stop until
 * there is light or they are out (the OSRS wiki's Darkness and Light sources). Teleports and every way out work in the dark, a
 * tinderbox lights what was put out, and near the rope out of the swamp's caves one finds the way without being asked.
 *
 * 4cX7sdvHg7k (11 August 2007) shows a candle at the gas: "flares brightly", six ticks, "The swamp gas explodes!" with a burst on
 * the player, dark at once, the hit a tick later; the minimap is black for as long as there is no light. There the insects are heard
 * twelve ticks or more after the light goes out.
 *
 * The insects come as recorded twice, tick for tick alike (OSRS 3199 t10389 to t10423, 3015 t1080 to t1115): heard after 15 ticks, all over
 * one after 30, and the first bite two ticks later.
 *
 * UNVERIFIED (CW-78): which burst it is (firewave_impact is orange and as long as the film's), and how hard gas hits, for which the wiki has both a
 * quarter of the hitpoints level and 12. A film of the bites, or of somebody healthy at the gas, would settle them.
 */
interface Place {
    name: string;
    areas: Area[];
    gas?: Area[];
    exit?: { object: number; x: number; y: number; level: number; option: string; within: number };
}
const PLACES: readonly Place[] = data.places;
export const DARK_AREAS: Area[] = PLACES.flatMap(({ areas }) => areas);

/** The overlays by how dark it is; 0 is bright. */
const OVERLAYS = [null, 97, 98, 96] as const;
const PITCH_DARK = 3;
const HEARD_AT = 15;
const SWARMED_AT = 30;
export const BITTEN_AT = 32;
const BITE = 1;
const FLARES_FOR = 6;
/** firewave_impact, about waist high. */
const BURST = { id: 157, height: 92 };
const HIT_AFTER = 1;
const GAS_HURTS = 0.25;
const Sound = { SWARM: 'rs:sound/insect_swarm', BITES: 'rs:sound/insect_bites', EXPLODES: 'rs:sound/lantern_explodes' } as const;

const isIn = (areas: Area[] | undefined, position: Position): boolean => !!areas?.some(area => areaContains(area, position));

const placeAt = (position: Position): Place | undefined => PLACES.find(({ areas }) => isIn(areas, position));

export const isDarkAt = (position: Position): boolean => placeAt(position) !== undefined;

/** How dark it is for the player where they stand, from 0 to 3. */
export const darknessFor = (player: Player): 0 | 1 | 2 | 3 =>
    isDarkAt(player.position) ? (Math.max(0, PITCH_DARK - brightnessOf(player)) as 0 | 1 | 2 | 3) : 0;

/** Whether the player has a single light, where they cannot be without one. */
export const isOnlyLight = (player: Player): boolean =>
    (isDarkAt(player.position) || isIn(data.keepsLight, player.position)) &&
    lightsOn(player).filter(({ brightness }) => brightness > 0).length === 1;

interface Stay {
    overlay: number | null;
    unlit: number;
    inGas: number;
}
const stays = new WeakMap<Player, Stay>();

const show = (player: Player, stay: Stay): void => {
    const overlay = OVERLAYS[darknessFor(player)];
    if (overlay === stay.overlay) {
        return;
    }
    const pitchDark = OVERLAYS[PITCH_DARK];
    if (overlay === pitchDark || stay.overlay === pitchDark) {
        player.outgoingPackets.setMinimapState(overlay === pitchDark ? MinimapState.BLACK : MinimapState.NORMAL);
    }
    if (overlay === null) {
        player.interfaceState.closeScreenOverlayWidget(stay.overlay!);
    } else {
        player.interfaceState.openScreenOverlayWidget(overlay);
    }
    stay.overlay = overlay;
};

/** Shows the dark as it is now, for one whose light has just changed. */
export const lightChanged = (player: Player): void => {
    const stay = stays.get(player);
    if (stay) {
        show(player, stay);
    }
};

/** Sends one near a way out through it, as if they had asked for it. */
const findTheWayOut = (player: Player, { exit }: Place): boolean => {
    if (!exit || Math.max(Math.abs(player.position.x - exit.x), Math.abs(player.position.y - exit.y)) > exit.within) {
        return false;
    }
    const at = new Position(exit.x, exit.y, exit.level);
    const { object, cacheOriginal } = activeWorld.findObjectAtLocation(player, exit.object, at);
    if (!object) {
        return false;
    }
    player.sendMessage('You manage to find your way to the exit.');
    void player.actionPipeline.call('object_interaction', player, object, findObject(exit.object), at, exit.option, cacheOriginal);
    return true;
};

const insects = (player: Player, place: Place, stay: Stay): void => {
    if (darknessFor(player) < PITCH_DARK) {
        stay.unlit = 0;
        return;
    }
    stay.unlit++;
    if (stay.unlit === HEARD_AT) {
        player.sendMessage('You hear tiny insects skittering over the ground...');
        player.playSound(Sound.SWARM);
    } else if (stay.unlit === SWARMED_AT) {
        if (findTheWayOut(player, place)) {
            // Time to climb: one who turns back is bitten all the same
            stay.unlit = HEARD_AT;
            return;
        }
        player.sendMessage('Tiny biting insects swarm all over you!');
        player.playSound(Sound.BITES);
    }
    if (stay.unlit >= BITTEN_AT) {
        dealDamage(player, { damage: BITE });
    }
};

/** A bare flame flares up where there is gas, and if it is still there a little later the gas explodes and puts it out. */
const gas = (player: Player, place: Place, stay: Stay): void => {
    const flame = lightsOn(player).find(({ open }) => open);
    if (!flame || !isIn(place.gas, player.position)) {
        stay.inGas = 0;
        return;
    }
    if (stay.inGas === 0) {
        player.sendMessage(`Your ${flame.called} flares brightly!`);
    }
    if (stay.inGas++ < FLARES_FOR) {
        return;
    }
    stay.inGas = 0;
    putOut(player, ({ open }) => open);
    player.sendMessage('The swamp gas explodes!');
    player.playSound(Sound.EXPLODES);
    player.playGraphics(BURST);
    const damage = Math.min(hitpointsOf(player), Math.floor(maxHitpointsOf(player) * GAS_HURTS));
    dealDamage(player, { damage, delay: HIT_AFTER });
    show(player, stay);
};

/** Keeps the dark about the player, a tick at a time, for as long as they are in it. */
export const enterTheDark = async (player: Player): Promise<void> => {
    if (stays.has(player)) {
        return;
    }
    const stay: Stay = { overlay: null, unlit: 0, inGas: 0 };
    stays.set(player, stay);
    show(player, stay);
    try {
        // On the world's clock: a task of the player's own each tick would keep closing whatever they have open
        for (await activeWorld.ticks(1); player.inWorld; await activeWorld.ticks(1)) {
            show(player, stay);
            const place = placeAt(player.position);
            if (!place) {
                return;
            }
            // One a script holds is left alone until it lets go of them
            if (!player.lock.has('cutscene') && !isDying(player)) {
                gas(player, place, stay);
                insects(player, place, stay);
            }
        }
    } finally {
        // At a logout too: the wait starts afresh at the next login, as OSRS's does
        stays.delete(player);
    }
};

/*
 * UNVERIFIED (CW-79): that an attack in the dark is refused without a word: "it is impossible to attack anything" (the OSRS wiki),
 * and no source has a line; 2009scape says nothing either. A recording, or a film, of one trying would settle it.
 */
setAttackRule('darkness', player => (darknessFor(player) === PITCH_DARK ? '' : undefined));
