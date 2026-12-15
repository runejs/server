import { join } from 'path';
import { cacheModelCount, itemEdits, itemMap, onItemChanged, reloadItems, useItemEdits } from '@engine/config/config-handler';
import { type ItemEdit, editProblems } from '@engine/config/item-edits';
import { activeWorld } from '@engine/world';
import { logger } from '@runejs/common';
import { type AdminRequest, registerAdminOp } from '@server/admin/admin-server';
import { dynamicQuestRoot } from '../quests/dynamic/store';

/**
 * Live edits to static items (CACHE-DATA-PLAN.md phase 9). The operator or the keeper changes an `rs:` item on the
 * running server; the edit is kept beside the quest canon, so it survives a restart and travels to git with
 * `canon.sh pull`. Server facts apply at once; what the client draws goes out as a definition (item-definitions).
 */

const text = (request: AdminRequest, field: string): string => {
    const value = request[field];
    if (typeof value !== 'string' || value.length === 0) {
        throw new Error(`${field} is required`);
    }
    return value;
};

useItemEdits(join(dynamicQuestRoot(), 'item-edits.json'))
    .then(changed => changed.length && logger.info(`[item edits] ${changed.length} item(s) edited live: ${changed.join(', ')}`))
    .catch(error => logger.error(`[item edits] ${error.message}`));

// Someone wearing an item whose stats changed fights with the new ones from now on.
onItemChanged(item => {
    for (const player of activeWorld?.playerList ?? []) {
        if (player?.equipment.has(item.gameId)) {
            player.equipmentChanged();
        }
    }
});

/** Changes one static item live: { key, edit }. Fields given replace what the item's edit said before. */
registerAdminOp('item_edit', async request => {
    const key = text(request, 'key');
    const edit = (request.edit ?? {}) as ItemEdit;
    const errors = editProblems(key, edit, itemMap, cacheModelCount());
    if (errors.length || !itemEdits) {
        return { errors: errors.length ? errors : ['live edits are not open'] };
    }
    itemEdits.set(key, edit);
    try {
        return { errors: [], changed: await reloadItems() };
    } catch (error) {
        // The configs refused it after all: take it back so nothing half-applied is kept.
        itemEdits.remove(key);
        return { errors: [(error as Error).message] };
    }
});

/** Takes a key's live edit away: the item is its committed config again. */
registerAdminOp('item_edit_remove', async request => {
    if (!itemEdits?.remove(text(request, 'key'))) {
        return { errors: ['that item has no live edit'] };
    }
    return { errors: [], changed: await reloadItems() };
});

/** Every live edit, by key. */
registerAdminOp('item_edits', () => itemEdits?.all() ?? {});

/** Reads the item configs and the live edits again (files changed under the server, a canon pull or push). */
registerAdminOp('items_reload', async () => {
    itemEdits?.reload();
    return { changed: await reloadItems() };
});

export default {
    pluginId: 'rs:item_edits',
    hooks: [],
};
