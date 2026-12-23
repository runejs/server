import { PASS } from '@engine/action/hook/action-hook';
import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { boostStat } from '@plugins/combat/core/effects';
import { SKILL_CAPES } from './skillcape-keys';

/**
 * A skillcape raises its skill to 100 as it is put on, until that wears off, and again when it is taken off and put back on or
 * operated in the equipment tab: the RuneScape wiki's page of the day they came, 18 October 2006 (Cape of Achievement, rev 30840).
 * The Quest point cape has no skill.
 *
 * UNVERIFIED (MF-80): that it is one level on what the skill is at, so that a lowered one is not filled, and that Hitpoints and
 * Prayer have it once a minute, are the OSRS wiki's; that nothing is said when it gives nothing, and that logging in with one on
 * gives none, are by likeness. A film from before November 2006 of a cape being operated would settle them.
 */
const ONCE_A_MINUTE: readonly SkillName[] = ['hitpoints', 'prayer'];
const MINUTE_TICKS = 100;

const skillOf = new Map<number, SkillName>(
    Object.entries(SKILL_CAPES).flatMap(([name, { untrimmed, trimmed }]) =>
        name === 'questpoint'
            ? []
            : [untrimmed, trimmed].flatMap(key =>
                  key ? [[gameId(key), (name === 'constitution' ? 'hitpoints' : name) as SkillName] as [number, SkillName]] : [],
              ),
    ),
);

const boostedAt = new WeakMap<Player, Map<SkillName, number>>();

const boost = (player: Player, skill: SkillName): void => {
    const now = player.tickQueue.currentTick;
    const last = boostedAt.get(player) ?? new Map<SkillName, number>();
    if (ONCE_A_MINUTE.includes(skill) && now - (last.get(skill) ?? Number.NEGATIVE_INFINITY) < MINUTE_TICKS) {
        return;
    }
    boostStat(player, skill, 1, 0);
    boostedAt.set(player, last.set(skill, now));
};

const putOn: equipmentChangeActionHandler = ({ player, itemId, equipmentSlot }) => {
    // What a player logs in wearing is told without its slot
    if (equipmentSlot) {
        boost(player, skillOf.get(itemId)!);
    }
};

const operate: itemInteractionActionHandler = ({ player, itemId }) => {
    const skill = skillOf.get(itemId);
    if (!skill || !player.equipment.has(itemId)) {
        return PASS;
    }
    boost(player, skill);
};

const itemIds = [...skillOf.keys()];

export default {
    pluginId: 'rs:skillcape_boost',
    hooks: [
        // Before the cape's emote, and not in place of it
        { type: 'equipment_change', eventType: 'equip', itemIds, priority: 1, multi: true, handler: putOn },
        { type: 'item_interaction', widgets: widgets.equipment, options: 'operate', itemIds, priority: 1, mayPass: true, handler: operate },
    ],
} as ContentPlugin;
