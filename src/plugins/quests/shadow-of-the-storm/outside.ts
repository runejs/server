import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { tanyasEnd } from './scenes';
import { laysTanyasSigil } from './sigils';
import { Stage, isBetween, setStage, stageOf, stateOf, update } from './stages';

/**
 * What the demon's freedom does while it lasts, from Denath's going to the demon's coming: the roof of the temple comes down on whoever is
 * below, and a sandstorm blows over Uzer. Each for the player alone, since for nobody else is he free.
 */
export const TEMPLE: Area = { x: 2688, y: 4864, w: 64, h: 64, level: 0 };
/** UNVERIFIED (CQ-110 e): how far from the ruins it blows; both players were in the middle of them. */
export const UZER: Area = { x: 3456, y: 3072, w: 64, h: 64, level: 0 };

const isFree = (player: Player): boolean => isBetween(player, Stage.denathGone, Stage.eightAgain);
const isOut = (player: Player, area: Area): boolean => !activeWorld.playerOnline(player) || !areaContains(area, player.position);

/**
 * UNVERIFIED (CQ-110 e): how often the stones fall and the sand hurts: recorded after 4, 19, 41 and 93 ticks below, and twice in 80 ticks and
 * not at all in 45 above, in which there is no rule to be seen.
 */
const ONCE_IN = { rocks: 40, sand: 50 };
const isTime = (once: number): boolean => randomBetween(1, once) === 1;
/**
 * Neither falls on somebody who is in a talk or has a window open, which it would shut: the two hits of 3333 come in the tick before a talk
 * begins and in the one after another has ended (t2270 and t2282), as the game holds its timers back.
 */
const isBusy = ({ lock, interfaceState }: Player): boolean =>
    lock.has('cutscene') || !!interfaceState.widgetOpen('chatbox') || !!interfaceState.widgetOpen('screen');

const ROCKS = { graphic: 271, height: 128, shake: 10, sound: 'rs:sound/roof_collapse' };

const rocksFall = async (player: Player): Promise<void> => {
    player.playGraphics({ id: ROCKS.graphic, height: ROCKS.height, delay: 0 });
    player.camera.shake('height', ROCKS.shake, 0, 0);
    player.playSound(ROCKS.sound);
    // With the stones, a tick before they hurt (572 t1233, 3333 t2232)
    if (!stateOf(player).knowsRocks) {
        update(player, { knowsRocks: true });
        player.sendMessage('You are hit by falling rocks!');
    }
    await activeWorld.ticks(1);
    if (isOut(player, TEMPLE)) {
        player.camera.reset();
        return;
    }
    // A talk may have begun since they came loose, and the hit would shut it
    if (!isBusy(player)) {
        dealDamage(player, { damage: 1, atOnce: true });
    }
    await activeWorld.ticks(1);
    if (!player.lock.has('cutscene')) {
        player.camera.reset();
    }
};

const isDownThere = new WeakSet<Player>();
const TANYA_DIES = 8;

/** For as long as the player is below. Tanya's end is the first thing they see there (572 t1192). */
export const isInTemple = async (player: Player): Promise<void> => {
    if (isDownThere.has(player) || !isFree(player)) {
        return;
    }
    isDownThere.add(player);
    try {
        if (stageOf(player) === Stage.denathGone) {
            await playCutscene(player, tanyasEnd, { onTick: tick => tick === TANYA_DIES && setStage(player, Stage.tanyaDead) });
        }
        laysTanyasSigil(player);
        while (isFree(player) && !isOut(player, TEMPLE)) {
            if (!isBusy(player) && !isDying(player) && isTime(ONCE_IN.rocks)) {
                await rocksFall(player);
            }
            await activeWorld.ticks(1);
        }
    } finally {
        isDownThere.delete(player);
    }
};

const STORM = { overlay: 296, shake: 3, sound: 'rs:sound/agrith_sandstorm' };
const isUpThere = new WeakSet<Player>();

/** For as long as the player is in Uzer: 572 t1239, 3333 t2237, a tick after they have come up. */
export const isInUzer = async (player: Player): Promise<void> => {
    if (isUpThere.has(player) || !isFree(player)) {
        return;
    }
    isUpThere.add(player);
    try {
        await activeWorld.ticks(1);
        if (isOut(player, UZER)) {
            return;
        }
        player.interfaceState.openScreenOverlayWidget(STORM.overlay);
        player.camera.shake('height', STORM.shake, 0, 0);
        player.playSound(STORM.sound);
        if (!stateOf(player).knowsStorm) {
            update(player, { knowsStorm: true });
            player.sendMessage('You must fight your way against a sandstorm!');
        }
        while (isFree(player) && !isOut(player, UZER)) {
            if (!isBusy(player) && !isDying(player) && isTime(ONCE_IN.sand)) {
                dealDamage(player, { damage: 1, atOnce: true });
            }
            await activeWorld.ticks(1);
        }
    } finally {
        isUpThere.delete(player);
        if (activeWorld.playerOnline(player)) {
            player.interfaceState.closeScreenOverlayWidget(STORM.overlay);
            player.camera.reset();
        }
    }
};
