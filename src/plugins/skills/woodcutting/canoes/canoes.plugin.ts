import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { getVarbitMorphIndex, setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { SidebarTab, defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { updateCombatStyleWidget } from '@plugins/combat/combat-styles.plugin';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { bestAxe } from '../axes';
import { isCurrentChop, startChop } from '../current-chop';
import { rollChop } from '../chance';
import { CHOP_CYCLE_TICKS, TREES, WOODCUTTING_SOUNDS } from '../woodcutting.constants';
import {
    CANOE_LEVEL,
    CANOE_STATIONS,
    CANOE_TYPES,
    type CanoeStation,
    type CanoeType,
    DESTINATION_WIDGET,
    PADDLE_ANIMATION,
    PADDLE_LOOP_TICKS,
    PADDLE_TICKS,
    PUSH_ANIMATION,
    PUSH_TICKS,
    RIDE,
    SHAPE_WIDGET,
    STAGE,
    WILDERNESS_INDEX,
    WILDERNESS_POND,
    canReach,
    canoeTypeForShapeButton,
    canoeTypeForStage,
    destinationForTravelButton,
    stationFor,
    stationIndex,
} from './canoes.constants';

/**
 * What a player is doing with a canoe: which station they are at, and which canoe they have shaped, if any. Kept
 * on the player between the steps, which are separate clicks.
 */
interface CanoeProgress {
    station: number;
    type?: number;
}

const FALL_TICKS = 2;

/** A canoe station fells like an ordinary tree. */
const STATION_ODDS = TREES[0];

const progressOf = (player: Player): CanoeProgress | undefined => player.metadata.canoe as CanoeProgress | undefined;

const setProgress = (player: Player, progress: CanoeProgress | undefined): void => {
    player.metadata.canoe = progress;
};

const show = (player: Player, station: CanoeStation, stage: number): void => setVarbit(player, station.varbit, stage);

/**
 * "Chop-down": fell the station's tree, swing by swing as at any tree, then leave it ready to shape.
 */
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
        player.sendMessage('You do not have an axe which you have the woodcutting level to use.');
        return;
    }

    const generation = startChop(player);
    player.sendMessage('You swing your axe at the tree.');

    for (;;) {
        player.playAnimation(axe.animationId);
        player.playSound(WOODCUTTING_SOUNDS.CHOP[0]);
        try {
            await player.tickQueue.requestTicks({ ticks: CHOP_CYCLE_TICKS, type: QueueType.WEAK });
        } catch {
            player.stopAnimation();
            return;
        }
        if (!isCurrentChop(player, generation)) {
            return;
        }
        if (rollChop(STATION_ODDS, axe, player.skills.getLevel('woodcutting'))) {
            break;
        }
    }

    player.stopAnimation();
    player.playSound(WOODCUTTING_SOUNDS.TREE_FALLS);
    player.sendMessage('You fell the tree.');
    show(player, station, STAGE.FALLEN);
    setProgress(player, { station: stationIndex(station) });

    try {
        await player.tickQueue.requestTicks({ ticks: FALL_TICKS, type: QueueType.SOFT });
    } catch {
        return;
    }
    show(player, station, STAGE.SHAPE);
};

/**
 * "Shape-Canoe": the choice of canoe, on its interface.
 */
const shapeCanoe: objectInteractionActionHandler = ({ player, object }) => {
    const station = stationFor(object.objectId);
    if (!station) {
        return;
    }
    setProgress(player, { ...progressOf(player), station: stationIndex(station) });
    player.interfaceState.openWidget(SHAPE_WIDGET, { slot: 'screen' });

    // Light up every canoe the player has the level for, and dim the rest, so the choice reads as it should.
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
    const progress = progressOf(player);
    if (!type || !progress) {
        return;
    }
    player.interfaceState.closeAllSlots();

    if (player.skills.getLevel('woodcutting') < type.level) {
        player.sendMessage(`You need a Woodcutting level of ${type.level} to make a ${type.name} canoe.`);
        return;
    }
    const axe = bestAxe(player);
    if (!axe) {
        player.sendMessage('You do not have an axe which you have the woodcutting level to use.');
        return;
    }

    const station = CANOE_STATIONS[progress.station];
    player.playAnimation(axe.animationId);
    try {
        await player.tickQueue.requestTicks({ ticks: CHOP_CYCLE_TICKS, type: QueueType.WEAK });
    } catch {
        player.stopAnimation();
        return;
    }
    player.stopAnimation();
    player.skills.addExp('woodcutting', type.experience);
    player.sendMessage(`You make a ${type.name} canoe.`);
    show(player, station, type.floatStage);
    setProgress(player, { station: progress.station, type: CANOE_TYPES.indexOf(type) });
};

/**
 * The canoe a player has at a station: what they shaped, or, after a relog, what the station shows them.
 */
const canoeAt = (player: Player, station: CanoeStation): CanoeType | undefined => {
    const progress = progressOf(player);
    if (progress?.type !== undefined) {
        return CANOE_TYPES[progress.type];
    }
    return canoeTypeForStage(getVarbitMorphIndex(station.varbit, player.metadata.configs));
};

/**
 * "Float Log" / "Float Canoe": push the shaped canoe into the water.
 */
const floatCanoe: objectInteractionActionHandler = async ({ player, object }) => {
    const station = stationFor(object.objectId);
    const type = station && canoeAt(player, station);
    if (!station || !type) {
        return;
    }
    player.playAnimation(PUSH_ANIMATION);
    try {
        await player.tickQueue.requestTicks({ ticks: PUSH_TICKS, type: QueueType.WEAK });
    } catch {
        player.stopAnimation();
        return;
    }
    player.sendMessage(`You push the ${type.name} canoe into the water.`);
    show(player, station, type.paddleStage);
};

/**
 * "Paddle Log" / "Paddle Canoe": choose where to go, on the river map.
 */
const paddleCanoe: objectInteractionActionHandler = ({ player, object }) => {
    const station = stationFor(object.objectId);
    if (!station) {
        return;
    }
    setProgress(player, { ...progressOf(player), station: stationIndex(station) });
    player.interfaceState.openWidget(DESTINATION_WIDGET, { slot: 'screen' });
};

/**
 * The trip: the player sits paddling in their own canoe on a hidden channel while the banks drift past, with
 * the minimap blacked out and the side tabs blank, as the 2006 cutscene had it. Whatever happens, the player
 * is put back the way they were.
 */
const ride = async (player: Player, scene: typeof RIDE.river | typeof RIDE.cave, type: CanoeType): Promise<void> => {
    const { boat } = scene;
    // A normal delay, as for a teleport: the player's own input is ignored for the trip, while the SOFT waits
    // below still run under it (TIMING-PIPELINES-PROPOSAL.md, section 3C). It ends with the last wait.
    player.delayManager.applyDelay(PADDLE_TICKS);
    setVarbit(player, RIDE.canoeVarbit, CANOE_TYPES.indexOf(type) + 1);
    player.outgoingPackets.setMinimapState(MinimapState.BLACK);
    defaultPlayerTabWidgets().forEach((_, tab) => player.setSidebarWidget(tab, null));
    player.teleport(new Position(boat.x, boat.y, 0));

    const scenery = await placeScenery(player, scene);
    try {
        for (let tick = 0; tick < PADDLE_TICKS; tick++) {
            if (tick % PADDLE_LOOP_TICKS === 0) {
                player.playAnimation(PADDLE_ANIMATION);
            }
            await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
            await driftScenery(scenery, scene);
        }
    } finally {
        for (const npc of scenery) {
            activeWorld.deregisterNpc(npc);
        }
        player.stopAnimation();
        setVarbit(player, RIDE.canoeVarbit, 0);
        player.outgoingPackets.setMinimapState(MinimapState.NORMAL);
        defaultPlayerTabWidgets().forEach((widgetId, tab) => {
            if (tab === SidebarTab.COMBAT) {
                updateCombatStyleWidget(player);
            } else {
                player.setSidebarWidget(tab, widgetId);
            }
        });
    }
};

/**
 * One piece of scenery on each bank, ahead of the boat, taking the kinds in turn.
 */
const placeScenery = async (player: Player, scene: typeof RIDE.river | typeof RIDE.cave): Promise<Npc[]> => {
    const placed: Npc[] = [];
    let kind = 0;
    for (const dx of RIDE.bankOffsets) {
        const npcId = scene.scenery[kind++ % scene.scenery.length];
        placed.push(
            await activeWorld.spawnNpc(
                npcId,
                new Position(scene.boat.x + dx, scene.boat.y + RIDE.sceneryAhead, 0),
                'SOUTH',
                0,
                player.instance.instanceId,
            ),
        );
    }
    return placed;
};

/**
 * Each piece slides one tile towards and past the boat; one that has gone far enough behind starts again ahead.
 * Scenery cannot walk here, so a piece is re-placed rather than moved.
 */
const driftScenery = async (scenery: Npc[], scene: typeof RIDE.river | typeof RIDE.cave): Promise<void> => {
    for (let i = 0; i < scenery.length; i++) {
        const npc = scenery[i];
        const dy = npc.position.y - scene.boat.y - 1;
        const nextDy = dy < RIDE.sceneryBehind ? RIDE.sceneryAhead : dy;
        activeWorld.deregisterNpc(npc);
        scenery[i] = await activeWorld.spawnNpc(npc.id, new Position(npc.position.x, scene.boat.y + nextDy, 0), 'SOUTH');
    }
};

const chooseDestination: buttonActionHandler = async ({ player, buttonId }) => {
    const to = destinationForTravelButton(buttonId);
    const progress = progressOf(player);
    if (to === undefined || !progress) {
        return;
    }
    player.interfaceState.closeAllSlots();

    const from = CANOE_STATIONS[progress.station];
    const type = canoeAt(player, from);
    if (!type) {
        return;
    }
    const destinationName = to === WILDERNESS_INDEX ? WILDERNESS_POND.name : CANOE_STATIONS[to].name;
    if (!canReach(type, progress.station, to)) {
        player.sendMessage(
            to === progress.station ? 'You are already here.' : `Your ${type.name} canoe can't get you as far as ${destinationName}.`,
        );
        return;
    }

    player.sendMessage(`You paddle towards ${destinationName}.`);

    const landing = to === WILDERNESS_INDEX ? WILDERNESS_POND.arrive : CANOE_STATIONS[to].arrive;
    await ride(player, to === WILDERNESS_INDEX ? RIDE.cave : RIDE.river, type);

    show(player, from, STAGE.STANDING);
    setProgress(player, undefined);
    player.teleport(new Position(landing.x, landing.y, 0));
    player.sendMessage(`You arrive at ${destinationName}. Your canoe sinks.`);
};

const STATION_IDS = CANOE_STATIONS.map(station => station.objectId);

export default {
    pluginId: 'rs:canoes',
    hooks: [
        { type: 'object_interaction', objectIds: STATION_IDS, options: 'chop-down', walkTo: true, handler: chopDown },
        { type: 'object_interaction', objectIds: STATION_IDS, options: 'shape-canoe', walkTo: true, handler: shapeCanoe },
        { type: 'object_interaction', objectIds: STATION_IDS, options: ['float log', 'float canoe'], walkTo: true, handler: floatCanoe },
        { type: 'object_interaction', objectIds: STATION_IDS, options: ['paddle log', 'paddle canoe'], walkTo: true, handler: paddleCanoe },
        { type: 'button', widgetId: SHAPE_WIDGET, handler: chooseCanoe },
        { type: 'button', widgetId: DESTINATION_WIDGET, handler: chooseDestination },
    ],
} as ContentPlugin;
