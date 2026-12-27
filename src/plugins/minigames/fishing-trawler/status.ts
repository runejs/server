import type { Player } from '@engine/world/actor/player/player';
import type { Condition } from './murphy-calls';

/** The strip over the game at sea (interface 366): its bar of water is drawn from a varp, up to a hundred, and the rest is written. */
const STATUS = 366;
const WATER_VARP = 391;
const Child = { netOkay: 26, netRipped: 27, catch: 28, time: 29 };

const timeOf = (minutesLeft: number): string => {
    if (minutesLeft === 0) {
        return 'Under 1 min';
    }
    return `${minutesLeft} ${minutesLeft === 1 ? 'min' : 'mins'}`;
};

export const showStatus = (player: Player, { water, fish, ripped, minutesLeft }: Condition): void => {
    if (player.interfaceState.screenOverlayWidget !== STATUS) {
        player.interfaceState.openScreenOverlayWidget(STATUS);
    }
    player.outgoingPackets.updateClientConfig(WATER_VARP, water);
    const texts: [number, string][] = [
        [Child.netOkay, ripped ? '' : 'Okay'],
        [Child.netRipped, ripped ? 'Ripped!' : ''],
        [Child.catch, fish === 0 ? 'Nothing' : `${fish} fish`],
        [Child.time, timeOf(minutesLeft)],
    ];
    texts.forEach(([childId, text]) => player.modifyWidget(STATUS, { childId, text }));
};

export const clearStatus = (player: Player): void => {
    player.outgoingPackets.updateClientConfig(WATER_VARP, 0);
    player.interfaceState.closeScreenOverlayWidget(STATUS);
};
