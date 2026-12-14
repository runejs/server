import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import type { Item } from '@engine/world/items/item';
import type { WorldItem } from '@engine/world/items/world-item';
import type { Position } from '@engine/world/position';
import type { LandscapeObject, ObjectConfig } from '@runejs/filestore';
import { type Observation, objectKind } from './observe';

/**
 * Turns a dispatched action into what the observation log records, from the arguments the engine hands the action's
 * pipe. Cast members are left out: what players do with them is already the beats' business.
 */
export const observationOf = (
    action: string,
    args: readonly unknown[],
    isCast: (npcKey: string) => boolean,
): { player: Player; observation: Observation } | null => {
    switch (action) {
        case 'npc_interaction': {
            const [player, npc, , option] = args as [Player, Npc, Position, string];
            return isCast(npc.key) ? null : { player, observation: { kind: 'npc', ...npcTarget(npc), option } };
        }
        case 'item_on_npc': {
            const [player, npc, , item] = args as [Player, Npc, Position, Item];
            return isCast(npc.key) ? null : { player, observation: { kind: 'use', ...npcTarget(npc), item: itemKey(item.itemId) } };
        }
        case 'object_interaction': {
            const [player, object, config, , option] = args as [Player, LandscapeObject, ObjectConfig, Position, string];
            return { player, observation: { kind: objectKind(option), ...objectTarget(object, config), option } };
        }
        case 'item_on_object': {
            const [player, object, config, , item] = args as [Player, LandscapeObject, ObjectConfig, Position, Item];
            return { player, observation: { kind: 'use', ...objectTarget(object, config), item: itemKey(item.itemId) } };
        }
        case 'spawned_item_interaction': {
            const [player, worldItem, option] = args as [Player, WorldItem, string];
            return option === 'pick-up'
                ? { player, observation: { kind: 'pickup', ...itemTarget(worldItem.itemId, worldItem.position) } }
                : null;
        }
        case 'item_interaction': {
            const [player, itemId, , , , option] = args as [Player, number, number, number, number, string];
            return option === 'drop' ? { player, observation: { kind: 'drop', ...itemTarget(itemId, player.position) } } : null;
        }
        case 'npc_death': {
            const [{ npc, killer }] = args as [NpcDeathAction];
            return killer && isPlayer(killer) && !isCast(npc.key)
                ? { player: killer, observation: { kind: 'kill', ...npcTarget(npc) } }
                : null;
        }
        default:
            return null;
    }
};

const tileOf = (position: Position) => ({ x: position.x, y: position.y, level: position.level });

const npcTarget = (npc: Npc) => ({ target: npc.key, name: npc.name, at: tileOf(npc.position) });

const objectTarget = (object: LandscapeObject, config: ObjectConfig) => ({
    target: String(object.objectId),
    name: config?.name ?? `object ${object.objectId}`,
    at: { x: object.x, y: object.y, level: object.level },
});

const itemKey = (itemId: number): string => findItem(itemId)?.key ?? String(itemId);

const itemTarget = (itemId: number, position: Position) => ({
    target: itemKey(itemId),
    name: findItem(itemId)?.name ?? `item ${itemId}`,
    at: tileOf(position),
});
