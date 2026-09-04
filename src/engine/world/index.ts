import type { TickDriver } from '@engine/world/tick-driver';
import { World } from '@engine/world/world';

/**
 * The singleton instance of this game world.
 */
export let activeWorld: World;

/**
 * Creates a new instance of the game world and assigns it to the singleton world variable.
 */
export const activateGameWorld = async (tickDriver?: TickDriver): Promise<World> => {
    activeWorld = new World(tickDriver);
    await activeWorld.startup();
    return activeWorld;
};
