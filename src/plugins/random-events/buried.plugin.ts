import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { addRandomEvent } from './core/events';
import { bringGuardian } from './core/guardians';

/**
 * Who comes to a grave: the zombie, "attracted by the sight of freshly buried bones", and the shade, who guards the burial site
 * (tip.it, 31 October 2006; Jagex's article, 2 November 2006). Both come in flames, in the moment the bones are in the ground: on
 * film for the shade (GwSL0nKsiqk, 28 March 2007). The rest is Lost City 377's (macro_event_zombie.rs2, macro_event_shade.rs2).
 */
const ZOMBIES = ['rs:zombie:419', 'rs:zombie:420', 'rs:zombie:421', 'rs:zombie:422', 'rs:zombie:423', 'rs:zombie:424'];
const SHADES = ['rs:shade', 'rs:shade:426', 'rs:shade:427', 'rs:shade:428', 'rs:shade:429', 'rs:shade:430'];
const RISES_TICKS = 4;
/** zamorak_flame */
const FLAMES = 78;

const risesInFlames = (npc: Npc, cry: string): void => {
    npc.say(cry);
    npc.instance.playGraphic(npc.position.copy(), FLAMES);
};

addRandomEvent({
    key: 'zombie',
    comesOf: ({ work }) => work === 'burying',
    begin: player =>
        bringGuardian(player, {
            npcs: ZOMBIES,
            comes: ({ npc }) => {
                risesInFlames(npc, 'Brainsssss...');
                // UNVERIFIED (MT-64), heard in no recording and on no film: zombie_moan by Lost City 377 alone.
                player.playSound('rs:sound/zombie_moan');
            },
            after: RISES_TICKS,
        }),
});

addRandomEvent({
    key: 'shade',
    comesOf: ({ work }) => work === 'burying',
    begin: player =>
        bringGuardian(player, {
            npcs: SHADES,
            comes: ({ npc }) => risesInFlames(npc, 'Leave this place mortal!'),
            after: RISES_TICKS,
        }),
});

export default { pluginId: 'rs:random_event_buried', hooks: [] } satisfies ContentPlugin;
