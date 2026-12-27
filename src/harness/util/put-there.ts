import type { Player } from '@engine/world/actor/player/player';

/** The packet that updates the players, and how it begins for a player whom a script has put on a tile: 1, and two bits that say so. */
const UPDATE_PLAYERS = 92;
const PUT_ON_A_TILE = 0b111;

/**
 * Writes down how the player's own client is told of each teleport from now on, out of the packets sent: that they appear on the tile, or that it
 * is to walk them there. `stop` leaves the packets alone again.
 */
export const hearsOfTeleports = (player: Player): { told: string[]; stop: () => void } => {
    const { outgoingPackets } = player;
    const queue = outgoingPackets.queue.bind(outgoingPackets);
    const told: string[] = [];
    const spy = jest.spyOn(outgoingPackets, 'queue').mockImplementation((packet, updateTask) => {
        if (packet.packetId === UPDATE_PLAYERS && packet[0] >> 5 === PUT_ON_A_TILE) {
            const { x, y, level } = player.position;
            told.push(`${(packet[0] >> 4) & 1 ? 'appears on' : 'walks to'} ${x},${y},${level}`);
        }
        queue(packet, updateTask);
    });
    return { told, stop: () => spy.mockRestore() };
};
