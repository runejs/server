import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { bringEvent, expectEvents, makeEventDue, randomEventKeys, turnBringsEvent } from './core/events';
import { diesInRoom, stayOn } from './core/rooms';

/**
 * `::randomevent <name>` brings that event to the operator who asks; without a name, a chance is due, and their next turn at a skill
 * brings one.
 */
const bring: commandActionHandler = ({ player, args, isConsole }) => {
    const key = String(args.name).replaceAll('_', ' ');
    if (key === 'due') {
        makeEventDue(player);
        player.sendLogMessage('An event is due at your next turn at a skill.', isConsole);
    } else if (!randomEventKeys().includes(key)) {
        player.sendLogMessage(
            `There is no such event. There are: ${randomEventKeys()
                .map(each => each.replaceAll(' ', '_'))
                .join(', ')}.`,
            isConsole,
        );
    } else if (!bringEvent(player, key)) {
        player.sendLogMessage('It cannot come to you here and now.', isConsole);
    }
};

export default {
    pluginId: 'rs:random_events',
    hooks: [
        {
            type: 'player_init',
            handler: ({ player }) => {
                expectEvents(player);
                stayOn(player);
            },
        },
        {
            type: 'player_death_rules',
            handler: ({ player, rules }) => {
                const back = diesInRoom(player);
                if (back) {
                    rules.dropItems = false;
                    rules.respawnAt = back;
                }
            },
        },
        { type: 'skill_turn', handler: ({ player, ...turn }) => turnBringsEvent(player, turn) },
        {
            type: 'player_command',
            commands: ['randomevent'],
            args: [{ name: 'name', type: 'string', defaultValue: 'due' }],
            handler: bring,
        },
    ],
} satisfies ContentPlugin;
