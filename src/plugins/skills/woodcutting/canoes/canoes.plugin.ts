import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { getVarbitMorphIndex, setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { walkOver } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { bestAxe } from '../axes';
import { WOODCUTTING_SOUNDS } from '../woodcutting.constants';
import {
    BOARD_FROM,
    BUILD_SOUND_DELAY,
    CANOE_LEVEL,
    CANOE_STATIONS,
    CANOE_TYPES,
    CARVING,
    CAVE,
    CanoeSound,
    type CanoeStation,
    type CanoeType,
    DESTINATION_WIDGET,
    FELL_FROM,
    RIVER,
    SHAPE_WIDGET,
    SINKING_CANOE,
    STAGE,
    Seq,
    Ticks,
    WILDERNESS_INDEX,
    WILDERNESS_POND,
    arrivalLines,
    canReach,
    canoeTypeForShapeButton,
    canoeTypeForStage,
    destinationForTravelButton,
    stationFor,
    stationIndex,
} from './canoes.constants';
import { ride } from './ride';

/**
 * Canoes, tick by tick as recorded (canoes.constants). The recordings have no line for felling, shaping, pushing or setting
 * off, and neither has this.
 *
 * UNVERIFIED (MF-57): the two refusals to fell a station; that it falls at the first swing whatever the axe (all ten recorded
 * ones did); and that a station out of the canoe's reach has no Travel option. A 2006 video, or Jagex's Knowledge Base page on
 * canoes, would settle them.
 */

/** The station whose canoe the player is shaping or boarding, between one click and the next. */
const stationInHand = (player: Player): CanoeStation | undefined => CANOE_STATIONS[player.metadata.canoe?.station ?? -1];

const show = (player: Player, station: CanoeStation, stage: number): void => setVarbit(player, station.varbit, stage);

/** The canoe a station shows the player, if there is one. */
const canoeAt = (player: Player, station: CanoeStation): CanoeType | undefined =>
    canoeTypeForStage(getVarbitMorphIndex(station.varbit, player.metadata.configs));

/** Waits, or returns false when the player walks off or does something else. */
const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/** Along the bank to the tile the work is done from. */
const standAt = async (player: Player, { at }: CanoeStation, from: { x: number; y: number }): Promise<void> => {
    const { x, y } = player.position;
    if (x === at.x + from.x && y !== at.y + from.y) {
        await walkOver(player, 0, at.y + from.y - y, 'run');
    }
};

const animateStation = (player: Player, object: LandscapeObject): void =>
    player.outgoingPackets.animateLocationObject(object, new Position(object.x, object.y, object.level), Seq.STATION);

/** "Chop-down": one swing and the station falls, ready to shape. */
const chopDown: objectInteractionActionHandler = async ({ player, object }) => {
    const station = stationFor(object.objectId);
    if (!station) {
        return;
    }
    if (player.skills.getLevel('woodcutting') < CANOE_LEVEL) {
        player.sendMessage(`You need a Woodcutting level of ${CANOE_LEVEL} to make a canoe.`);
        return;
    }
    const axe = bestAxe(player);
    if (!axe) {
        player.sendMessage('You need an axe to chop down this tree.');
        player.sendMessage('You do not have an axe which you have the woodcutting level to use.');
        return;
    }
    await standAt(player, station, FELL_FROM);
    if (!(await wait(player, Ticks.BEFORE_SWING))) {
        return;
    }
    player.playAnimation(axe.animationId);
    player.playSound(WOODCUTTING_SOUNDS.CHOP);
    if (!(await wait(player, Ticks.FALL))) {
        player.stopAnimation();
        return;
    }
    player.stopAnimation();
    player.playSound(WOODCUTTING_SOUNDS.TREE_FALLS);
    // A canoe left at another station goes when this one is started (OSRS wiki, Canoe)
    for (const other of CANOE_STATIONS) {
        if (other !== station && getVarbitMorphIndex(other.varbit, player.metadata.configs) !== STAGE.STANDING) {
            show(player, other, STAGE.STANDING);
        }
    }
    show(player, station, STAGE.FALLEN);
    animateStation(player, object);
    try {
        await player.tickQueue.requestTicks({ ticks: Ticks.FALL, type: QueueType.SOFT });
    } catch {
        return;
    }
    show(player, station, STAGE.SHAPE);
};

/** "Shape-Canoe": the choice of canoe, lit for every one the player has the level for. */
const shapeCanoe: objectInteractionActionHandler = async ({ player, object }) => {
    const station = stationFor(object.objectId);
    if (!station) {
        return;
    }
    await standAt(player, station, BOARD_FROM);
    player.metadata.canoe = { station: stationIndex(station) };
    player.interfaceState.openWidget(SHAPE_WIDGET, { slot: 'screen' });
    const level = player.skills.getLevel('woodcutting');
    for (const type of CANOE_TYPES) {
        const canMake = level >= type.level;
        player.outgoingPackets.toggleWidgetVisibility(SHAPE_WIDGET, type.litLayer, !canMake);
        if (type.dimLayer !== null) {
            player.outgoingPackets.toggleWidgetVisibility(SHAPE_WIDGET, type.dimLayer, canMake);
        }
    }
};

const chooseCanoe: buttonActionHandler = async ({ player, buttonId }) => {
    const type = canoeTypeForShapeButton(buttonId);
    const station = stationInHand(player);
    if (!type || !station) {
        return;
    }
    player.interfaceState.closeAllSlots();
    const axe = bestAxe(player);
    const carving = axe && CARVING[axe.itemId];
    if (!carving || player.skills.getLevel('woodcutting') < type.level) {
        return;
    }
    const carve = async (ticks: number): Promise<boolean> => {
        for (let tick = 0; tick < ticks; tick++) {
            player.playAnimation(carving.animation);
            if (!(await wait(player, 1))) {
                player.stopAnimation();
                return false;
            }
        }
        return true;
    };
    // The first stroke comes a tick after the choice
    if (!(await wait(player, 1))) {
        return;
    }
    for (;;) {
        player.playSound(CanoeSound.BUILD, 1, BUILD_SOUND_DELAY);
        if (!(await carve(Ticks.CARVE))) {
            return;
        }
        if (statRandom(player.skills.getLevel('woodcutting'), carving.low, carving.high)) {
            break;
        }
        player.playAnimation(carving.animation);
        if (!(await wait(player, Ticks.CARVE_AGAIN))) {
            player.stopAnimation();
            return;
        }
    }
    player.stopAnimation();
    player.skills.addExp('woodcutting', type.experience);
    show(player, station, type.floatStage);
};

/** "Float Log" / "Float Canoe": rolls the shaped canoe into the water. */
const floatCanoe: objectInteractionActionHandler = async ({ player, object }) => {
    const station = stationFor(object.objectId);
    const type = station && canoeAt(player, station);
    if (!station || !type) {
        return;
    }
    await standAt(player, station, BOARD_FROM);
    show(player, station, type.rollStage);
    player.playAnimation(Seq.PUSH);
    animateStation(player, object);
    player.playSound(CanoeSound.ROLL);
    try {
        await player.tickQueue.requestTicks({ ticks: Ticks.ROLL, type: QueueType.SOFT });
    } catch {
        return;
    }
    show(player, station, type.paddleStage);
};

/** "Paddle Log" / "Paddle Canoe": the river map, with where the player is and where this canoe can go. */
const paddleCanoe: objectInteractionActionHandler = async ({ player, object }) => {
    const station = stationFor(object.objectId);
    const type = station && canoeAt(player, station);
    if (!station || !type) {
        return;
    }
    await standAt(player, station, BOARD_FROM);
    const here = stationIndex(station);
    player.metadata.canoe = { station: here };
    player.interfaceState.openWidget(DESTINATION_WIDGET, { slot: 'screen' });
    const { outgoingPackets } = player;
    CANOE_STATIONS.forEach(({ layer, youAreHere }, to) => {
        outgoingPackets.toggleWidgetVisibility(DESTINATION_WIDGET, layer, !canReach(type, here, to));
        outgoingPackets.toggleWidgetVisibility(DESTINATION_WIDGET, youAreHere, to !== here);
    });
    outgoingPackets.toggleWidgetVisibility(DESTINATION_WIDGET, WILDERNESS_POND.layer, !canReach(type, here, WILDERNESS_INDEX));
};

const chooseDestination: buttonActionHandler = async ({ player, buttonId }) => {
    const to = destinationForTravelButton(buttonId);
    const from = stationInHand(player);
    const type = from && canoeAt(player, from);
    if (to === undefined || !from || !type || !canReach(type, stationIndex(from), to)) {
        return;
    }
    player.interfaceState.closeAllSlots();
    player.metadata.canoe = undefined;

    const { lands } = to === WILDERNESS_INDEX ? WILDERNESS_POND : CANOE_STATIONS[to];
    if (!(await ride(player, to === WILDERNESS_INDEX ? CAVE : RIVER, type, new Position(lands.x, lands.y, 0)))) {
        return;
    }
    show(player, from, STAGE.STANDING);
    arrivalLines(to).forEach(line => player.sendMessage(line));
    player.playSound(CanoeSound.SINK);
    const sinks = CANOE_STATIONS[to]?.sinks;
    if (sinks) {
        const canoe: LandscapeObject = {
            objectId: SINKING_CANOE,
            x: sinks.x,
            y: sinks.y,
            level: 0,
            type: 10,
            orientation: sinks.orientation,
        };
        void player.instance.spawnTemporaryGameObject(canoe, new Position(sinks.x, sinks.y, 0), Ticks.SINK);
    }
};

const STATION_IDS = CANOE_STATIONS.map(station => station.objectId);
/** Shaping, pushing and boarding begin on the tick the player gets there. */
const atOnce = { type: 'object_interaction', objectIds: STATION_IDS, walkTo: true, arriveDelay: false };

export default {
    pluginId: 'rs:canoes',
    hooks: [
        { ...atOnce, options: 'chop-down', handler: chopDown },
        { ...atOnce, options: 'shape-canoe', handler: shapeCanoe },
        { ...atOnce, options: ['float log', 'float canoe'], handler: floatCanoe },
        { ...atOnce, options: ['paddle log', 'paddle canoe'], handler: paddleCanoe },
        {
            type: 'button',
            widgetId: SHAPE_WIDGET,
            buttonIds: CANOE_TYPES.flatMap(({ shapeButtons }) => shapeButtons),
            handler: chooseCanoe,
        },
        {
            type: 'button',
            widgetId: DESTINATION_WIDGET,
            buttonIds: [...CANOE_STATIONS, WILDERNESS_POND].flatMap(({ travelButtons }) => travelButtons),
            handler: chooseDestination,
        },
    ],
} as ContentPlugin;
