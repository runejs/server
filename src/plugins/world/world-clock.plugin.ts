import type { PlayerCommandActionHook, commandActionHandler } from '@engine/action/pipe/player-command.action';
import { activeWorld } from '@engine/world';

/**
 * A game day in server ticks. At a hundred ticks an hour, a day passes in twenty-four minutes.
 */
export const TICKS_PER_HOUR = 100;
export const HOURS_PER_DAY = 24;

let offsetTicks = 0;

/**
 * The time of day, counted in world ticks so it advances whether or not anyone is online and stands still when the
 * world does. Content reads it for conditions such as "at night"; the harness sets it for a scene.
 */
export const worldClock = {
    /**
     * The hour of the day, 0 up to 24, with the fraction of the hour.
     */
    hour(): number {
        const ticks = (activeWorld.currentTick + offsetTicks) % (TICKS_PER_HOUR * HOURS_PER_DAY);
        return ticks / TICKS_PER_HOUR;
    },

    setHour(hour: number): void {
        const wanted = ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
        offsetTicks = Math.round(wanted * TICKS_PER_HOUR) - activeWorld.currentTick;
    },

    isNight(): boolean {
        const hour = this.hour();
        return hour >= 21 || hour < 5;
    },
};

const clockCommand: commandActionHandler = ({ player, args }) => {
    const hour = Number(args.hour);
    if (!Number.isNaN(hour) && args.hour !== undefined) {
        worldClock.setHour(hour);
    }
    const now = worldClock.hour();
    const minutes = Math.floor((now % 1) * 60);
    player.sendMessage(`The time is ${Math.floor(now)}:${minutes < 10 ? '0' : ''}${minutes}${worldClock.isNight() ? ', night' : ''}.`);
};

export default {
    pluginId: 'rs:world_clock',
    hooks: [
        {
            type: 'player_command',
            commands: ['clock', 'time'],
            args: [{ name: 'hour', type: 'number', defaultValue: -1 }],
            handler: clockCommand,
        } as PlayerCommandActionHook,
    ],
};
