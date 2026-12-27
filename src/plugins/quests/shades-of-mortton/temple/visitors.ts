import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { areaContains } from '@engine/world/map/area';
import { RESOURCES_PER_CENT, SANCTITY_PER_CENT, Stage, stageOf, stateOf, updateVisit, visitOf } from '../stages';
import { SENT_EVERY, loarsTakeTheirTurn } from './loars';
import { repairStateOf } from './temple';

/** Whoever is at the temple: their sanctity, and the counter over their game (flamtaer_temple.rs2, OSRS 1846). */
const SURROUNDINGS = { x: 3492, y: 3308, w: 27, h: 16 };
export const isAtTemple = ({ position }: Player): boolean => position.level === 0 && areaContains(SURROUNDINGS, position);

const COUNTER = 328;
const Varp = { repaired: 343, resources: 344, sanctity: 345 } as const;
/** Written so often, by the clock that Razmire keeps for all of it (Lost City; every fourth tick recorded). */
const COUNTED_EVERY = SENT_EVERY;

const FULL_PER_CENT = 100;
export const sanctityOf = (player: Player): number => visitOf(player).sanctity / SANCTITY_PER_CENT;
const SHADE_SLAIN = 60;
/** A per cent of it goes in so many ticks, counted from the first try. */
const DRAINS_EVERY = 100;

const counting = new Set<Player>();
const drainsFrom = new Map<Player, number>();

export const showCounter = (player: Player): void => {
    if (!counting.has(player)) {
        counting.add(player);
        writeCounter(player);
        player.interfaceState.openScreenOverlayWidget(COUNTER);
    }
};

const writeCounter = (player: Player): void => {
    const { outgoingPackets } = player;
    outgoingPackets.updateClientConfig(Varp.repaired, repairStateOf(player.instance));
    outgoingPackets.updateClientConfig(Varp.resources, Math.floor(stateOf(player).resources / RESOURCES_PER_CENT));
    outgoingPackets.updateClientConfig(Varp.sanctity, Math.floor(sanctityOf(player)));
};

/** Its clock runs from the first try on, whether anything came of it or not. */
export const beginsToDrain = (player: Player): void => {
    if (!drainsFrom.has(player)) {
        drainsFrom.set(player, activeWorld.currentTick);
    }
};

/** Nothing is added to a hundred per cent; what brings it there may go over. */
export const addSanctity = (player: Player, amount: number): void => {
    if (sanctityOf(player) < FULL_PER_CENT) {
        visitOf(player).sanctity += amount;
    }
};

const drains = (player: Player, from: number): void => {
    const visit = visitOf(player);
    if (visit.sanctity > 0 && (activeWorld.currentTick - from) % DRAINS_EVERY === 0 && activeWorld.currentTick !== from) {
        visit.sanctity = Math.max(0, visit.sanctity - SANCTITY_PER_CENT);
    }
};

export const templesTick = (): void => {
    const now = activeWorld.currentTick;
    loarsTakeTheirTurn(now % SENT_EVERY === 0);
    for (const [player, from] of drainsFrom) {
        if (player.inWorld) {
            drains(player, from);
        } else {
            drainsFrom.delete(player);
        }
    }
    for (const player of counting) {
        if (!player.inWorld) {
            counting.delete(player);
        } else if (!isAtTemple(player)) {
            counting.delete(player);
            player.interfaceState.closeScreenOverlayWidget(COUNTER);
        } else if (now % COUNTED_EVERY === 0) {
            writeCounter(player);
        }
    }
};

/** A shade slain at the temple by somebody Ulsquire has seen the remains of one from. */
export const shadeSlainThere: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || stageOf(killer) <= Stage.remainsToUlsquire || !areaContains(SURROUNDINGS, npc.position)) {
        return;
    }
    addSanctity(killer, SHADE_SLAIN);
    beginsToDrain(killer);
    if (isAtTemple(killer)) {
        showCounter(killer);
    }
    updateVisit(killer, {});
};
