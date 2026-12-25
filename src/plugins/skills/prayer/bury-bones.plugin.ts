import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { itemMap, widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { schedule } from '@engine/world/task';

/**
 * Burying bones, as recorded (plans/server/review/prayer.md PR-2..PR-6; cap3279, cap91, cap75, r237 cap1108): on the
 * click, "You dig a hole in the ground...", the pick-up-from-the-floor animation (827) and `bones_down` (2738), the
 * bone gone and the Prayer XP given; the next tick "You bury the bones.", the same words for every bone. One bury every
 * two ticks at most. Which tick the bone leaves the inventory (OSRS the click's, LC 377 the next) is a needs-source row.
 * Every item with a `prayerBuryXp` buries; its XP is the checklist's (PR-6).
 *
 * UNVERIFIED (CB-13): that tick is OSRS's, the click's own; Lost City 377 has the next. A 2005-07 video would settle
 * it.
 */
const BURY_TICKS = 2;
const lastBury = new WeakMap<Player, number>();

const action: itemInteractionActionHandler = details => {
    const { player, option } = details;

    if (option !== 'bury') return;

    if (!player.canMove()) return;

    // Bones bury only with a `prayerBuryXp`, which may be zero
    const xp = details.itemDetails.metadata?.prayerBuryXp;
    if (xp === undefined || xp === null) {
        return;
    }
    const now = player.tickQueue.currentTick;
    if (now - (lastBury.get(player) ?? Number.NEGATIVE_INFINITY) < BURY_TICKS) {
        return;
    }
    lastBury.set(player, now);

    player.sendMessage('You dig a hole in the ground...');
    player.playAnimation(animationIds.buryBones);
    player.removeItem(details.itemSlot);
    player.playSound(soundIds.buryBones);
    player.skills.addExp(Skill.PRAYER, xp);
    // The next world tick: the click is handled before this tick's queue runs, so a queued tick would land in this one
    void schedule(1).then(() => {
        if (player.hasLeft) {
            return;
        }
        player.sendMessage('You bury the bones.');
        skillTurnTaken(player, { work: 'burying' });
    });
};

/** Every item that buries, by its `prayerBuryXp`. */
const allBones: number[] = Object.values(itemMap)
    .filter(item => item.metadata?.prayerBuryXp !== undefined)
    .map(item => item.gameId)
    .filter(id => typeof id === 'number');

export default {
    pluginId: 'rs:prayer_bury_bones',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'bury',
            itemIds: allBones,
            handler: action,
            cancelOtherActions: true,
        },
    ],
};
