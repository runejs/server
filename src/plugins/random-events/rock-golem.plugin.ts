import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { addRandomEvent } from './core/events';
import { bringGuardian } from './core/guardians';

/**
 * The rock golem, whom mining may wake (macro_event_rock_golem.rs2). Its cry is on film, letter by letter (vL0-EwN076w, 12 November
 * 2007). It strikes only at arm's length: the stones it throws came on 5 December 2006, by Jagex's own news.
 */
const GOLEMS = ['rs:rock_golem', 'rs:rock_golem:414', 'rs:rock_golem:415', 'rs:rock_golem:416', 'rs:rock_golem:417', 'rs:rock_golem:418'];

addRandomEvent({
    key: 'rock golem',
    comesOf: ({ work }) => work === 'mining',
    begin: player =>
        bringGuardian(player, {
            npcs: GOLEMS,
            comes: ({ npc }) => {
                npc.say('Rrrraaarrrrggghhhh, flee human!');
                // UNVERIFIED (MT-64), heard in no recording and on no film: rock_spirit_appear by Lost City 377 alone.
                player.playSound('rs:sound/rock_spirit_appear');
            },
            after: 3,
        }),
});

export default { pluginId: 'rs:random_event_rock_golem', hooks: [] } satisfies ContentPlugin;
