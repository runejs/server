import { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';

/** What a client would be sent, for one who has none: each packet by its name, for whoever asks. */
const unsent = (told?: (packet: string, ...args: unknown[]) => void): Player['outgoingPackets'] =>
    new Proxy({} as Player['outgoingPackets'], {
        get:
            (_, packet) =>
            (...args: unknown[]) =>
                told?.(String(packet), ...args),
    });

/**
 * One more player in the world for a scene that has only two clients: seen by both, and doing nothing by themselves. Returns them with
 * what takes them away again. `told` hears every packet their client would have been sent.
 */
export const placeBystander = async (
    world: World,
    username: string,
    at: Position,
    told?: (packet: string, ...args: unknown[]) => void,
): Promise<{ player: Player; leave: () => void }> => {
    const player = new Player(null!, null!, null!, 0, username, '', false);
    Object.defineProperty(player, 'outgoingPackets', { value: unsent(told) });
    // Or the world turns them away some ticks on, as one whose client cannot show its newest items
    player.metadata.clientFeatures = ~0;
    if (!world.registerPlayer(player)) {
        throw new Error('The world is full.');
    }
    await player.init();
    player.interfaceState.closeAllSlots();
    // Nobody is watching their screen, and nothing of theirs is kept
    player.update = () => Promise.resolve();
    player.save = () => undefined;
    player.settings.autoRetaliateEnabled = false;
    player.teleport(at);
    return {
        player,
        leave: () => {
            world.chunkManager.getChunkForWorldPosition(player.position).removePlayer(player);
            world.deregisterPlayer(player);
        },
    };
};
