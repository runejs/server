import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * `::runes [set]` fills the inventory with the runes for a set of spells, a thousand of each, for testing magic:
 * `strike`, `bolt`, `blast`, `wave`, `curse`, `bind`, `teleport` or `all` (the default).
 */
const AMOUNT = 1000;

const ELEMENTS = ['rs:air_rune', 'rs:water_rune', 'rs:earth_rune', 'rs:fire_rune'];

const SETS: Record<string, string[]> = {
    strike: [...ELEMENTS, 'rs:mind_rune'],
    bolt: [...ELEMENTS, 'rs:chaos_rune'],
    blast: [...ELEMENTS, 'rs:death_rune'],
    wave: [...ELEMENTS, 'rs:blood_rune'],
    curse: ['rs:body_rune', 'rs:soul_rune', 'rs:water_rune', 'rs:earth_rune'],
    bind: ['rs:nature_rune', 'rs:water_rune', 'rs:earth_rune'],
    teleport: ['rs:law_rune', 'rs:air_rune', 'rs:water_rune', 'rs:earth_rune', 'rs:fire_rune'],
};
SETS.all = [...new Set(Object.values(SETS).flat())];

const runes: commandActionHandler = ({ player, args }) => {
    const set = String(args.set ?? 'all')
        .trim()
        .toLowerCase();
    const keys = SETS[set];
    if (!keys) {
        player.sendMessage(`Rune sets: ${Object.keys(SETS).join(', ')}.`);
        return;
    }
    for (const key of keys) {
        const item = findItem(key);
        if (!item) {
            player.sendMessage(`There is no item ${key}.`);
            continue;
        }
        if (!player.giveItem({ itemId: item.gameId, amount: AMOUNT })) {
            player.sendMessage('Your inventory is full.');
            return;
        }
    }
    player.sendMessage(`${AMOUNT} of each rune for the ${set} spells.`);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:runes_command',
    hooks: [
        {
            type: 'player_command',
            commands: 'runes',
            args: [{ name: 'set', type: 'string', defaultValue: 'all' }],
            handler: runes,
        },
    ],
};

export default plugin;
