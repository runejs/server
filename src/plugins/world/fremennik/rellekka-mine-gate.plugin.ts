import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';
import { stepThrough } from '@plugins/objects/doors/walk-through-door';

/**
 * The gate of the mine north of Rellekka: for those who have done The Fremennik Trials, which is not built, so for nobody yet.
 */
const GATE = ['rs:object/4311', 'rs:object/4312'];
const QUEST = 'rs:the_fremennik_trials';
/** The gate's own sound, as recorded. */
const GATE_SOUND = 67;

/**
 * Through it as OSRS records it (cap1851, cap102, cap799): onto the gate's tile, and from the south a step further the tick after.
 * It is never seen to stand open.
 *
 * UNVERIFIED (MR-40): the line, and that it was so in 2006. It is OSRS's (the wiki's Transcript:The Fremennik Trials); the RuneScape
 * wiki of 4 January 2007 says only that all of Rellekka is for those who have done the quest. A film of somebody refused would
 * settle it.
 */
const pass: objectInteractionActionHandler = async ({ player, position }) => {
    if (!questStageReached(questProgressOf(player, QUEST), 'complete')) {
        player.sendMessage('Only Fremenniks may pass this gate.');
        return;
    }
    const { x, y, level } = position;
    const goingIn = player.position.y <= y;
    player.playSound(GATE_SOUND);
    stepThrough(player, new Position(x, y, level));
    if (goingIn) {
        await player.delayManager.applyDelay(1);
        stepThrough(player, new Position(x, y + 1, level));
    }
};

export default {
    pluginId: 'rs:rellekka_mine_gate',
    hooks: [{ type: 'object_interaction', objectIds: GATE, options: 'open', walkTo: true, handler: pass }],
} as ContentPlugin;
