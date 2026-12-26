import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { putOut } from '@plugins/items/light-sources';
import { onObstacle, walkOver } from '@plugins/skills/agility/obstacles';
import { Stage, reach, stageOf, stateOf, update } from './stages';

/**
 * The lift to the flooded level, the valve that lets the water into its works, and the ghost that shuts it again. hauntedmine_lift.rs2;
 * ticks, tiles and stances as in recording 1768 (t5773 to 5815).
 */
const VALVE_SOUND = 'rs:sound/squeaky_valve';

const openValve = (player: Player): void => {
    if (stateOf(player).waterFlows) {
        player.sendMessage('The valve is already open.');
        return;
    }
    update(player, { valveUnlocked: true, waterFlows: true });
    player.sendMessage('You open the valve. Water begins to flow through the lift mechanism.');
    player.playSound(VALVE_SOUND);
};

export const turnValve: objectInteractionActionHandler = ({ player }) => {
    // By the hand alone: whoever comes with the key goes by this stage unseen, as in the recording
    reach(player, Stage.foundLift);
    if (!stateOf(player).valveUnlocked) {
        player.sendMessage('The valve seems to be locked in position. There is a small keyhole in the side.');
        return;
    }
    openValve(player);
};

export const keyInValve: itemOnObjectActionHandler = ({ player }) => {
    if (!stateOf(player).valveUnlocked) {
        player.sendMessage('The key unlocks the valve.');
    }
    openValve(player);
};

const GHOST = 'rs:mischievous_ghost';
/** Where the way to the lift begins: it rises as the player comes there with the water flowing. */
export const GHOSTS_CORNER: Area = { x: 2800, y: 4512, w: 4, h: 5, level: 0 };
const RISES_AT = new Position(2802, 4516, 0);
/** Its way to the valve, a tile a tick. */
const WAY = [
    [2802, 4501],
    [2804, 4499],
    [2807, 4496],
] as const;
const VALVE = new Position(2808, 4496, 0);
/** bossghost_summon, _fade_in and _fade_out. The recording has newer ones of Old School's in their place. */
const Seq = { rises: 1437, fadesIn: 1438, fadesOut: 1439 };
/** How it changes on the way, by the ticks since it rose: at 2802,4513; 4507; 4505; 4503; 2803,4500; 2805,4498. */
const CHANGES: [tick: number, animation: number][] = [
    [3, Seq.fadesOut],
    [9, Seq.fadesIn],
    [11, Seq.fadesOut],
    [13, Seq.fadesIn],
    [16, Seq.fadesOut],
    [18, Seq.fadesIn],
];
/** It has the valve in its hands before the water stops, and is gone soon after. */
const TURNS_VALVE = 24;
const WATER_STOPS = 27;
const VANISHES = { fades: 26, gone: 28 };

// UNVERIFIED (CQ-104): how far off it is heard. The recording's player had gone down by then, and was told nothing
const WITHIN_HEARING = 64;

/** Whom it is after already. */
const haunted = new WeakSet<Player>();

export const ghostRises: areaEnterActionHandler = async ({ player }) => {
    if (!stateOf(player).waterFlows || haunted.has(player)) {
        return;
    }
    haunted.add(player);
    const shutValve = (): void => update(player, { waterFlows: false });
    // Whoever leaves the world meanwhile finds it shut
    const stopListening = player.onLogout(shutValve);
    const ghost = await activeWorld.spawnNpc(GHOST, RISES_AT.copy(), 'SOUTH', 0, player.instance, { respawn: false });
    ghost.say('Ooooo Wooooo Woo');
    ghost.playAnimation(Seq.rises);
    for (let tick = 1; tick <= VANISHES.gone; tick++) {
        await activeWorld.ticks(1);
        if (tick === 1) {
            let [x, y]: [number, number] = [RISES_AT.x, RISES_AT.y];
            ghost.walkingQueue.clear();
            ghost.walkingQueue.valid = true;
            ghost.walkingQueue.forced = true;
            for (const [toX, toY] of WAY) {
                while (x !== toX || y !== toY) {
                    x += Math.sign(toX - x);
                    y += Math.sign(toY - y);
                    ghost.walkingQueue.add(x, y);
                }
            }
        }
        const change = CHANGES.find(([at]) => at === tick);
        if (change) {
            ghost.playAnimation(change[1]);
        }
        const isHere = activeWorld.playerOnline(player);
        if (tick === TURNS_VALVE) {
            ghost.face(VALVE);
            // Not to who has gone down by then: the recording's player is told nothing
            if (isHere && stateOf(player).waterFlows && player.position.withinInteractionDistance(VALVE, WITHIN_HEARING)) {
                player.sendMessage('You hear the sound of a valve being turned.');
                player.playSound(VALVE_SOUND);
            }
        } else if (tick === VANISHES.fades) {
            ghost.playAnimation(Seq.fadesOut);
        } else if (tick === WATER_STOPS) {
            stopListening();
            haunted.delete(player);
            if (isHere) {
                shutValve();
            }
        }
    }
    ghost.despawn();
};
const LANDING = new Position(2725, 4456, 0);
const LIFT_ABOVE = new Position(2807, 4493, 0);
const FALLS_SOUND = 'rs:sound/lift_fall';
/** human_wading_ready and human_wading. */
const WADING = scriptedStance(777, 776);
const SPLASH = 68;
/** From where the lift goes down to dry ground. */
const OUT_OF_THE_WATER = 4;

/** Whoever is lost in the water is found beside it: nobody walks out of it by themselves. */
const ashoreIfTheyLeave = (player: Player): (() => void) =>
    player.onLogout(() => player.teleport(new Position(LANDING.x, LANDING.y - OUT_OF_THE_WATER, 0)));

/** What the water does to whoever is dropped in it: lights first, tinderboxes after. */
const getsWet = (player: Player): void => {
    if (putOut(player, () => true).length) {
        player.playSound('rs:sound/sizzle');
    }
    let soaked = false;
    while (player.inventory.has('rs:tinderbox')) {
        const slot = player.inventory.findIndex(gameId('rs:tinderbox'));
        player.removeItem(slot);
        player.giveItem('rs:damp_tinderbox');
        soaked = true;
    }
    // UNVERIFIED (CQ-104): that a tinderbox is soaked too, and the line: Lost City's alone, neither recording has it
    if (soaked) {
        player.sendMessage('The water soaks your tinderbox!');
    }
};

export const goDown: objectInteractionActionHandler = async ({ player }) => {
    const isFirstRide = stageOf(player) < Stage.rodeLift;
    // UNVERIFIED (CQ-104): Lost City asks for the water at one stage alone, so that whoever never tried the valve would ride without; nobody could
    if (isFirstRide && !stateOf(player).waterFlows) {
        await dialogue([player], [text => `The lift doesn't respond, it needs to be powered in some way.`]);
        return;
    }
    player.sendMessage(
        isFirstRide
            ? 'You get in the lift. Now powered, the lift descends further into the mines...'
            : 'The lift descends further into the mines...',
    );
    reach(player, Stage.rodeLift);
    const stopListening = ashoreIfTheyLeave(player);
    await onObstacle(player, async () => {
        player.teleport(LANDING.copy());
        player.playSound(FALLS_SOUND);
        player.overrideStance(WADING);
        await activeWorld.ticks(2);
        player.sendMessage('...plunging you straight into the middle of a chamber flooded with water.');
        const wading = walkOver(player, 0, -OUT_OF_THE_WATER);
        // On dry ground with the last step, not after it (t5815)
        await activeWorld.ticks(OUT_OF_THE_WATER - 1);
        if (activeWorld.playerOnline(player)) {
            player.overrideStance(null);
            // On every ride, whatever one carries: 1768 t5815 with no light, 1846 t5355 with one that goes out
            player.sendMessage(`It's unlikely any of your light sources will dry off until you leave this dank cave.`);
            getsWet(player);
        }
        await wading;
    });
    stopListening();
};

/** Up again, from the bank (1846, t5576 to 5581). */
export const goUp: objectInteractionActionHandler = async ({ player, position }) => {
    // Too far round the water to reach it: nothing at all (1846 t5571, from 2722,4450)
    if (!player.position.withinInteractionDistance(position, OUT_OF_THE_WATER)) {
        return;
    }
    const stopListening = ashoreIfTheyLeave(player);
    await onObstacle(player, async () => {
        const { x, y } = player.position;
        await walkOver(player, LANDING.x - x, LANDING.y - OUT_OF_THE_WATER - y);
        await activeWorld.ticks(1);
        await walkOver(player, 0, 1);
        player.instance.playGraphic(player.position, SPLASH, 0, 0);
        player.playSound(FALLS_SOUND);
        player.overrideStance(WADING);
        await walkOver(player, 0, OUT_OF_THE_WATER - 1);
        player.teleport(LIFT_ABOVE.copy());
        player.overrideStance(null);
    });
    stopListening();
};
