import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { addRandomEvent } from './core/events';
import { bringGuardian } from './core/guardians';

/**
 * The river troll, "very possessive of their fish" (Jagex's article, 2 November 2006; macro_event_river_troll.rs2). It comes straight
 * after the line is cast, without smoke, and its cry is on film (X1KjOMAmJ_g, 4 February 2007). The splash is OSRS's, by Lost City's
 * note.
 */
const TROLLS = [
    'rs:river_troll',
    'rs:river_troll:392',
    'rs:river_troll:393',
    'rs:river_troll:394',
    'rs:river_troll:395',
    'rs:river_troll:396',
];

addRandomEvent({
    key: 'river troll',
    comesOf: ({ work }) => work === 'fishing',
    begin: player =>
        bringGuardian(player, {
            npcs: TROLLS,
            comes: ({ npc }) => {
                npc.say('Fishies be mine, leave dem fishies!');
                player.playSound('rs:sound/watersplash');
            },
            after: 3,
        }),
});

export default { pluginId: 'rs:random_event_river_troll', hooks: [] } satisfies ContentPlugin;
