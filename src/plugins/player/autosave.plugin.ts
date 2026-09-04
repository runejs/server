import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { Task } from '@engine/task/task';
import { TaskStackType } from '@engine/task/types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

/**
 * A minute of ticks: often enough that a crash costs a player little, rare enough that writing every online
 * player's save is free.
 */
export const AUTOSAVE_INTERVAL_TICKS = 100;

const STACK_GROUP = 'autosave';

/**
 * Writes one player's save every {@link AUTOSAVE_INTERVAL_TICKS} ticks for as long as that player object is the
 * one online under its name.
 *
 * The engine saves only on logout, so a crash or a killed process loses everything since login. The identity check
 * matters: once the player logs out and someone logs in again under the same name, a task still holding the old
 * object would otherwise overwrite the new session's save with stale data.
 */
export class AutosaveTask extends Task {
    public constructor(
        private readonly player: Player,
        private readonly stillOnline: (player: Player) => boolean,
    ) {
        super({ interval: AUTOSAVE_INTERVAL_TICKS, repeat: true, stackType: TaskStackType.STACK, stackGroup: STACK_GROUP });
    }

    public execute(): void {
        if (!this.stillOnline(this.player)) {
            this.stop();
            return;
        }
        this.player.save();
    }
}

const isSamePlayerOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const handler: playerInitActionHandler = ({ player }) => {
    activeWorld.enqueueTask(new AutosaveTask(player, isSamePlayerOnline));
};

export default {
    pluginId: 'rs:autosave',
    hooks: [{ type: 'player_init', handler }],
};
