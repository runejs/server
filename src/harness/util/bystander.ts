import { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';

/** What a client would be sent, for one who has none. */
const UNSENT = new Proxy({} as Player['outgoingPackets'], { get: () => () => undefined });

/**
 * One more player in the world for a scene that has only two clients: seen by both, and doing nothing by themselves. Returns them with
 * what takes them away again.
 */
export const placeBystander = async (world: World, username: string, at: Position): Promise<{ player: Player; leave: () => void }> => {
    const player = new Player(null!, null!, null!, 0, username, '', false);
    Object.defineProperty(player, 'outgoingPackets', { value: UNSENT });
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
