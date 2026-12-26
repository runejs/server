import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { Task } from '@engine/task/task';
import { TaskStackType } from '@engine/task/types';
import { activeWorld } from '@engine/world';
import type { World } from '@engine/world/world';

/**
 * A minute of ticks: often enough that a crash costs a player little, rare enough that writing every online
 * player's save is free.
 */
export const AUTOSAVE_INTERVAL_TICKS = 100;

const STACK_GROUP = 'autosave';

/**
 * Saves everybody, together, every {@link AUTOSAVE_INTERVAL_TICKS} ticks, for as long as anybody is there.
 *
 * Without it only a log out writes a save, so a crash or a killed process would lose everything since the last. Everybody in one turn, and not each at their own
 * minute: what one drops and another picks up is in two saves, and a server killed between those has it twice.
 */
export class AutosaveTask extends Task {
    public constructor(
        private readonly world: Pick<World, 'saveEverybody'>,
        private readonly anybodyThere: () => boolean,
    ) {
        super({ interval: AUTOSAVE_INTERVAL_TICKS, repeat: true, stackType: TaskStackType.STACK, stackGroup: STACK_GROUP });
    }

    public execute(): void {
        this.world.saveEverybody();
        // Once more after the last has gone, for what has become of the world's own files since
        if (!this.anybodyThere()) {
            this.stop();
        }
    }
}

const running = new WeakMap<World, AutosaveTask>();

const handler: playerInitActionHandler = () => {
    const world = activeWorld;
    if (!running.get(world)?.isActive) {
        const task = new AutosaveTask(world, () => world.playerList.some(Boolean));
        running.set(world, task);
        world.enqueueTask(task);
    }
};

export default {
    pluginId: 'rs:autosave',
    hooks: [{ type: 'player_init', handler }],
};
