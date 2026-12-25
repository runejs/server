import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { onFightStart } from '@plugins/combat/core/combat-loop';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { withinMeleeReach } from '@plugins/combat/core/reach';

/**
 * The highwaymen: "They yell 'Stand and Deliver!' as they attack you" (tip.it, 12 October 2006), once, as they come within three tiles
 * (Lost City 377's highwayman.rs2). They strike from beside.
 */
const HIGHWAYMEN = ['rs:highwayman', 'rs:highwayman:2677'];
const CALLS_FROM = 3;

const calls = async (highwayman: Npc, target: Actor): Promise<void> => {
    while (!withinMeleeReach(highwayman, target, CALLS_FROM)) {
        await schedule(1);
        if (!highwayman.exists || isDying(highwayman) || combatStateOf(highwayman).target !== target) {
            return;
        }
    }
    highwayman.say('Stand and deliver!');
};

onFightStart('highwayman', (attacker, target) => {
    if (isNpc(attacker) && HIGHWAYMEN.includes(attacker.key)) {
        void calls(attacker, target);
    }
});

export default { pluginId: 'rs:highwaymen', hooks: [] } satisfies ContentPlugin;
