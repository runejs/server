import { PASS } from '@engine/action/hook/action-hook';
import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { NpcDeathActionHook } from '@engine/action/pipe/npc-death.action';
import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { standsFor } from '@engine/world/script-length';
import type { LandscapeObject } from '@runejs/filestore';
import { opens } from '../../../../data/config/furniture.json';
import { type Scroll, scrollOf } from './scrolls';
import { solve } from './trail';

/**
 * The chests and drawers level 2's scrolls send to: locked to everybody, and to who carries the scroll with a note that hints at the one who
 * has the key. That one drops it while the scroll is carried. (Lost City 377's trail_clue_medium.rs2, chests.rs2 and drawers.rs2.)
 */
const OPEN = 536;
const SOUNDS = { chest: 'rs:sound/chest_open', drawers: 'rs:sound/cupboard_open' };
const STANDS_OPEN_TICKS = standsFor(5);
/** How long a key lies there: Lost City's ^lootdrop_duration, as any drop. */
const KEY_LIES_TICKS = 200;

type Kind = 'chest' | 'drawers';
const openOf = (object: number): { kind: Kind; open: number } => {
    const chest = opens.chests.find(({ closed }) => closed === object);
    return chest
        ? { kind: 'chest', open: chest.open }
        : { kind: 'drawers', open: opens.drawers.find(({ closed }) => closed === object)!.open };
};

const has = (player: Player, itemId: number): boolean => player.inventory.has(itemId);

/** Opens it for a while and takes the next scroll out; the key stays in the lock. */
const openWith = async (player: Player, object: LandscapeObject, { scroll, search }: Scroll): Promise<void> => {
    const { kind, open } = openOf(search!.object);
    player.playAnimation(OPEN);
    player.playSound(SOUNDS[kind]);
    await player.delayManager.scriptDelay(0);
    void player.instance.replaceGameObject(open, object, STANDS_OPEN_TICKS);
    await player.delayManager.scriptDelay(0);
    const key = search!.lock?.key;
    if (key !== undefined) {
        const slot = player.inventory.findIndex(key);
        if (slot === -1) {
            return;
        }
        player.removeItem(slot);
    }
    await solve(player, scrollOf(scroll)!, scroll, `You've found another clue scroll!`);
};

/** What the scrolls that send to locked things need: hooks for those things, for their keys, and for who drops them. */
export const lockHooks = (scrolls: Scroll[]): (ObjectInteractionActionHook | ItemOnObjectActionHook | NpcDeathActionHook)[] =>
    scrolls.flatMap(scroll => {
        const { search } = scroll;
        if (!search?.lock && !search?.opens) {
            return [];
        }
        const { object, x, y, level, lock } = search;
        const { kind } = openOf(object);
        const at = { x, y, level };
        const objectIds = `rs:object/${object}` as const;
        const isLocked = `The ${kind === 'chest' ? 'chest is' : 'drawers are'} locked.`;
        const opensIt: ObjectInteractionActionHook = {
            type: 'object_interaction',
            objectIds,
            options: 'open',
            at,
            walkTo: true,
            first: true,
            handler: ({ player, object }) => {
                if (!has(player, scroll.scroll)) {
                    return PASS;
                }
                if (lock && !has(player, lock.key)) {
                    void player.sendMessage(lock.note, true);
                    player.sendMessage(isLocked);
                    return;
                }
                return openWith(player, object, scroll);
            },
        };
        if (!lock) {
            return [opensIt];
        }
        return [
            opensIt,
            {
                type: 'object_interaction',
                objectIds,
                options: 'open',
                at,
                walkTo: true,
                handler: ({ player }) => void player.sendMessage(isLocked),
            },
            {
                type: 'item_on_object',
                objectIds,
                itemIds: lock.key,
                walkTo: true,
                handler: ({ player, object }) => {
                    const here = object.x === x && object.y === y && player.position.level === level;
                    if (!here || !has(player, scroll.scroll)) {
                        player.sendMessage('Nothing interesting happens.');
                        return;
                    }
                    void openWith(player, object, scroll);
                },
            },
            {
                type: 'npc_death',
                npcs: lock.from,
                handler: ({ npc, killer }) => {
                    if (!killer || !isPlayer(killer) || !has(killer, scroll.scroll)) {
                        return;
                    }
                    if (!has(killer, lock.key) && !killer.bank.has(lock.key)) {
                        npc.instance.spawnWorldItem({ itemId: lock.key, amount: 1 }, npc.position.clone(), {
                            owner: killer,
                            expires: KEY_LIES_TICKS,
                        });
                    }
                },
            },
        ];
    });
