import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { addRandomEvent } from './core/events';
import { bringGuardian } from './core/guardians';

/**
 * The tree spirit, whose home the player cuts down (macro_event_dryad.rs2). Its cry is Zybez's too (14 August 2006). On film it lets
 * go of a player who runs (eGLAXnneCsg, 22 August 2006). The green burst it comes in is OSRS's, by Lost City's note.
 */
const SPIRITS = [
    'rs:tree_spirit',
    'rs:tree_spirit:439',
    'rs:tree_spirit:440',
    'rs:tree_spirit:441',
    'rs:tree_spirit:442',
    'rs:tree_spirit:443',
];
/** snare_impact */
const BURST = { graphic: 180, height: 100 };

addRandomEvent({
    key: 'tree spirit',
    comesOf: ({ work }) => work === 'woodcutting',
    begin: player =>
        bringGuardian(player, {
            npcs: SPIRITS,
            comes: ({ npc }) => {
                npc.say('Leave these woods and never return!');
                player.playSound('rs:sound/dryad_appear');
                npc.instance.playGraphic(npc.position.copy(), BURST.graphic, BURST.height);
            },
            after: 2,
        }),
});

export default { pluginId: 'rs:random_event_tree_spirit', hooks: [] } satisfies ContentPlugin;
