import { join } from 'path';
import {
    applyItems,
    cacheModelCount,
    equipmentLimits,
    itemAdditions,
    itemEdits,
    itemMap,
    itemRegistry,
    liveItemChange,
    loadLiveItems,
    onItemChanged,
    reloadItems,
    useLiveItems,
} from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import {
    type AdditionRequest,
    NOTED_SUFFIX,
    additionFile,
    additionKey,
    keyNamespace,
    prepareAddition,
} from '@engine/config/item-additions';
import { type ItemEdit, editProblems } from '@engine/config/item-edits';
import { liveItemProblems } from '@engine/config/live-item-checks';
import { activeWorld } from '@engine/world';
import { logger } from '@runejs/common';
import { type AdminRequest, registerAdminOp } from '@server/admin/admin-server';
import { isSpecialAttackKey } from '../combat/core/specials';
import { dynamicQuestRoot } from '../quests/dynamic/store';

/**
 * Live changes to static items (docs/LIVE-ITEMS.md). The operator or the keeper changes an `rs:` item
 * on the running server (`item_edit`), or adds a new one (`item_add`); both are kept beside the quest canon, so they
 * survive a restart and travel to git with `canon.sh pull`, where nothing folds them into the item files unless
 * someone asks. Server facts apply at once; what the client draws goes out as a definition (item-definitions).
 * Every change is judged on the item the loader makes of it before anything is written.
 */

const text = (request: AdminRequest, field: string): string => {
    const value = request[field];
    if (typeof value !== 'string' || !value) {
        throw new Error(`"${field}" is required`);
    }
    return value;
};

useLiveItems(join(dynamicQuestRoot(), 'item-edits.json'), join(dynamicQuestRoot(), 'item-additions.json'))
    .then(changed => changed.length && logger.info(`[live items] ${changed.length} item(s) added or edited live: ${changed.join(', ')}`))
    .catch(error => logger.error(`[live items] ${error.message}`));

// Someone wearing an item whose stats changed fights with the new ones from now on.
onItemChanged(item => {
    for (const player of activeWorld?.playerList ?? []) {
        if (player?.equipment.has(item.gameId)) {
            player.equipmentChanged();
        }
    }
});

/** Changes one static item live: { key, edit }. Fields given replace what the item's edit said before. */
registerAdminOp('item_edit', request =>
    liveItemChange(async () => {
        const key = text(request, 'key');
        const edit = (request.edit ?? {}) as ItemEdit;
        const errors = editProblems(key, edit, itemMap, cacheModelCount());
        if (errors.length || !itemEdits) {
            return { errors: errors.length ? errors : ['live edits are not open'] };
        }
        let loaded: Awaited<ReturnType<typeof loadLiveItems>>;
        try {
            loaded = await loadLiveItems({ edit: { key, edit } });
        } catch (error) {
            return { errors: [(error as Error).message] };
        }
        const judged = liveItemProblems(itemMap[key], loaded.items[key], equipmentLimits(), isSpecialAttackKey);
        if (judged.errors.length) {
            return judged;
        }
        itemEdits.set(key, edit);
        return { errors: [], warnings: judged.warnings, changed: applyItems(loaded) };
    }),
);

/** Takes a key's live edit away: the item is its committed config (or its addition) again. */
registerAdminOp('item_edit_remove', request =>
    liveItemChange(async () => {
        if (!itemEdits?.remove(text(request, 'key'))) {
            return { errors: ['that item has no live edit'] };
        }
        return { errors: [], changed: await reloadItems() };
    }),
);

/** Every live edit, by key. */
registerAdminOp('item_edits', () => itemEdits?.all() ?? {});

/**
 * Adds an item live, `<namespace>:<slug>` (promises:hennings_whip), in a mod's namespace apart from the game's own rs:
 * items: { namespace, slug, clone, edit?, by? } copies an item and lays `edit` over the copy, { namespace, slug,
 * config, by? } takes a full item
 * config. It gets an id from the live range, can be given, worn, banked and saved at once, and stays live-only
 * (item-additions.json) until someone folds it into the files (added/<namespace>.json).
 */
registerAdminOp('item_add', request =>
    liveItemChange(async () => {
        if (!itemAdditions) {
            return { errors: ['live additions are not open'] };
        }
        itemAdditions.reload();
        const { addition, errors } = prepareAddition(request as unknown as AdditionRequest, {
            itemsDir: dataPath('config', 'items'),
            registered: key => itemRegistry.has(key),
            additions: itemAdditions,
            items: itemMap,
            modelCount: cacheModelCount(),
        });
        const { key } = additionKey(String(request.namespace ?? ''), String(request.slug ?? ''));
        if (!addition || !key) {
            return { errors };
        }
        // Numbers from the one item allocator: the lowest no item holds, committed, live or a quest's
        const ids = itemAdditions.peek(key, Boolean(addition.config.cache?.noted), skip => itemRegistry.lowestFree(undefined, skip));
        let loaded: Awaited<ReturnType<typeof loadLiveItems>>;
        try {
            loaded = await loadLiveItems({ add: { key, addition, ids } });
        } catch (error) {
            return { errors: [(error as Error).message] };
        }
        const clone = typeof request.clone === 'string' ? itemMap[request.clone] : null;
        const judged = liveItemProblems(clone ?? null, loaded.items[key], equipmentLimits(), isSpecialAttackKey);
        if (judged.errors.length) {
            return judged;
        }
        itemAdditions.add(key, addition, ids);
        applyItems(loaded);
        return { errors: [], warnings: judged.warnings, key, id: ids[key], noteId: ids[`${key}${NOTED_SUFFIX}`], file: addition.file };
    }),
);

/**
 * Gives an item added live a new key, as `<namespace>:<slug>`: { from, namespace, slug }. Its ids stay, so whoever
 * holds it keeps it; its old key, and its note's, become aliases, so a save that names them still loads it. Its edit
 * moves with it. For an item added before keys were namespaced (rs:hennings_whip), or put in the wrong namespace.
 */
registerAdminOp('item_rename', request =>
    liveItemChange(async () => {
        if (!itemAdditions) {
            return { errors: ['live additions are not open'] };
        }
        itemAdditions.reload();
        const from = text(request, 'from');
        const entry = itemAdditions.all()[from];
        const { key: to, error } = additionKey(String(request.namespace ?? ''), String(request.slug ?? ''));
        const errors = [
            ...(entry ? [] : [`${from} is not an item added live and not folded`]),
            ...(error ? [error] : []),
            ...(to && (itemRegistry.has(to) || itemMap[to] || itemAdditions.has(to) || itemAdditions.aliases()[to])
                ? [`${to} is, or was, an item's key`]
                : []),
        ];
        if (errors.length || !to) {
            return { errors };
        }
        itemAdditions.rename(from, to, { ...entry, file: additionFile(keyNamespace(to)) });
        itemEdits?.rename(from, to);
        const changed = await reloadItems();
        return { errors: [], from, key: to, id: itemMap[to]?.gameId, noteId: itemMap[`${to}${NOTED_SUFFIX}`]?.gameId, changed };
    }),
);

/** Every item added live and not yet folded: its id, its note's, the file the fold puts it in, and its config. */
registerAdminOp('item_additions', () => {
    const ids = itemAdditions?.ids() ?? {};
    return Object.fromEntries(
        Object.entries(itemAdditions?.all() ?? {}).map(([key, addition]) => [
            key,
            { id: ids[key], noteId: ids[`${key}${NOTED_SUFFIX}`], ...addition },
        ]),
    );
});

/** Reads the item configs, the live additions and the live edits again (files changed under the server, a canon pull or push). */
registerAdminOp('items_reload', () =>
    liveItemChange(async () => {
        itemEdits?.reload();
        itemAdditions?.reload();
        return { changed: await reloadItems() };
    }),
);

export default {
    pluginId: 'rs:item_edits',
    hooks: [],
};
