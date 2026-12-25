import type { ActionType } from '@engine/action/action-pipeline';
import type { AreaEnterActionHook } from '@engine/action/pipe/area-enter.action';
import type { AreaLeaveActionHook } from '@engine/action/pipe/area-leave.action';
import type { ButtonActionHook } from '@engine/action/pipe/button.action';
import type { CombatHitActionHook } from '@engine/action/pipe/combat-hit.action';
import type { CombatModifierActionHook } from '@engine/action/pipe/combat-modifier.action';
import type { EquipmentChangeActionHook } from '@engine/action/pipe/equipment-change.action';
import type { ItemInteractionActionHook } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnNpcActionHook } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ItemOnPlayerActionHook } from '@engine/action/pipe/item-on-player.action';
import type { ItemOnWorldItemActionHook } from '@engine/action/pipe/item-on-world-item.action';
import type { ItemSwapActionHook } from '@engine/action/pipe/item-swap.action';
import type { MagicOnItemActionHook } from '@engine/action/pipe/magic-on-item.action';
import type { MagicOnNPCActionHook } from '@engine/action/pipe/magic-on-npc.action';
import type { MagicOnObjectActionHook } from '@engine/action/pipe/magic-on-object.action';
import type { MagicOnPlayerActionHook } from '@engine/action/pipe/magic-on-player.action';
import type { MagicOnWorldItemActionHook } from '@engine/action/pipe/magic-on-world-item.action';
import type { MoveItemActionHook } from '@engine/action/pipe/move-item.action';
import type { NpcAttackActionHook } from '@engine/action/pipe/npc-attack.action';
import type { NpcDeathActionHook } from '@engine/action/pipe/npc-death.action';
import type { NpcDefeatActionHook } from '@engine/action/pipe/npc-defeat.action';
import type { NpcDyingActionHook } from '@engine/action/pipe/npc-dying.action';
import type { NpcInitActionHook } from '@engine/action/pipe/npc-init.action';
import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import type { PlayerCommandActionHook } from '@engine/action/pipe/player-command.action';
import type { PlayerDeathRulesActionHook } from '@engine/action/pipe/player-death-rules.action';
import type { PlayerDeathActionHook } from '@engine/action/pipe/player-death.action';
import type { PlayerDefeatActionHook } from '@engine/action/pipe/player-defeat.action';
import type { PlayerInitActionHook } from '@engine/action/pipe/player-init.action';
import type { PlayerInteractionActionHook } from '@engine/action/pipe/player-interaction.action';
import type { RegionChangeActionHook } from '@engine/action/pipe/region-change.action';
import type { SkillTurnActionHook } from '@engine/action/pipe/skill-turn.action';
import type { SpawnedItemInteractionHook } from '@engine/action/pipe/spawned-item-interaction.action';
import type { WidgetInteractionActionHook } from '@engine/action/pipe/widget-interaction.action';
import type { Quest } from '@engine/world/actor/player/quest';

/**
 * A pipe's hook interface with its `type` narrowed to the action it serves, so a plugin's hooks form a
 * discriminated union and each hook's filters are checked against the pipe that will read them.
 */
type HookOf<T extends ActionType, H> = Omit<H, 'type'> & { type: T };

/**
 * Every hook a content plugin may register, declared once in the pipe that consumes it.
 */
export type PluginHook =
    | HookOf<'button', ButtonActionHook>
    | HookOf<'widget_interaction', WidgetInteractionActionHook>
    | HookOf<'npc_init', NpcInitActionHook>
    | HookOf<'npc_interaction', NpcInteractionActionHook>
    | HookOf<'object_interaction', ObjectInteractionActionHook>
    | HookOf<'item_interaction', ItemInteractionActionHook>
    | HookOf<'item_on_object', ItemOnObjectActionHook>
    | HookOf<'item_on_npc', ItemOnNpcActionHook>
    | HookOf<'item_on_player', ItemOnPlayerActionHook>
    | HookOf<'item_on_item', ItemOnItemActionHook>
    | HookOf<'item_on_world_item', ItemOnWorldItemActionHook>
    | HookOf<'item_swap', ItemSwapActionHook>
    | HookOf<'move_item', MoveItemActionHook>
    | HookOf<'spawned_item_interaction', SpawnedItemInteractionHook>
    | HookOf<'magic_on_npc', MagicOnNPCActionHook>
    | HookOf<'magic_on_item', MagicOnItemActionHook>
    | HookOf<'magic_on_world_item', MagicOnWorldItemActionHook>
    | HookOf<'magic_on_object', MagicOnObjectActionHook>
    | HookOf<'magic_on_player', MagicOnPlayerActionHook>
    | HookOf<'player_init', PlayerInitActionHook>
    | HookOf<'player_command', PlayerCommandActionHook>
    | HookOf<'player_interaction', PlayerInteractionActionHook>
    | HookOf<'region_change', RegionChangeActionHook>
    | HookOf<'area_enter', AreaEnterActionHook>
    | HookOf<'area_leave', AreaLeaveActionHook>
    | HookOf<'equipment_change', EquipmentChangeActionHook>
    | HookOf<'combat_modifier', CombatModifierActionHook>
    | HookOf<'combat_hit', CombatHitActionHook>
    | HookOf<'npc_defeat', NpcDefeatActionHook>
    | HookOf<'npc_attack', NpcAttackActionHook>
    | HookOf<'player_defeat', PlayerDefeatActionHook>
    | HookOf<'player_death_rules', PlayerDeathRulesActionHook>
    | HookOf<'skill_turn', SkillTurnActionHook>
    | HookOf<'npc_death', NpcDeathActionHook>
    | HookOf<'npc_dying', NpcDyingActionHook>
    | HookOf<'player_death', PlayerDeathActionHook>;

/**
 * The shape of a content plugin's default export.
 */
export interface ContentPlugin {
    // Unique identifier for the plugin
    pluginId: string;

    // The hooks this plugin provides
    hooks?: PluginHook[];

    // Optional quests defined by this plugin
    quests?: Quest[];

    // Optional plugin configuration
    config?: {
        // Whether the plugin can be hot-reloaded
        reloadable?: boolean;

        // Plugin dependencies
        dependencies?: string[];

        // Plugin load priority (higher numbers load first)
        priority?: number;
    };
}
