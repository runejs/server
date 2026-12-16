import { existsSync } from 'fs';
import { join, resolve } from 'path';
import type { ActionHook } from '@engine/action/hook/action-hook';
import type { Quest } from '@engine/world/actor/player/quest';
import { logger } from '@runejs/common';
import { getFiles } from '@runejs/common/fs';

/**
 * The definition of a single content plugin.
 */
export class ContentPlugin {
    public pluginId: string;
    public hooks?: ActionHook[];
    public quests?: Quest[];
}

/** A loaded mod whose hooks load with the game's plugins. */
export interface ModHooks {
    namespace: string;
    /** The mod's folder (its hooks' sources are in `hooks/`). */
    dir: string;
}

/**
 * Where a mod's hooks load from: their compiled `.plugin.js` files under `modsBuildDir/<namespace>/hooks` in a built
 * server, and their `.plugin.ts` sources when the server itself runs from source (jest), so the hooks share its
 * modules.
 */
const modHookFiles = (mod: ModHooks, modsBuildDir: string): { dir: string; suffix: string } =>
    __filename.endsWith('.ts')
        ? { dir: resolve(mod.dir, 'hooks'), suffix: '.plugin.ts' }
        : { dir: resolve(modsBuildDir, mod.namespace, 'hooks'), suffix: '.plugin.js' };

/**
 * Searches for and parses all plugin files within the /plugins directory, and then each mod's hooks, in the mods'
 * load order. A mod's plugin ids are in its namespace (`gwd:graardor_fight`), so they never clash with the game's.
 */
export async function loadPluginFiles(mods: ModHooks[] = [], modsBuildDir: string = join('dist', 'mods')): Promise<ContentPlugin[]> {
    const pluginDir = join('.', 'dist', 'plugins');
    const relativeDir = join('..', '..', 'plugins');
    const plugins: ContentPlugin[] = [];

    for await (const path of getFiles(pluginDir, { type: 'whitelist', list: ['.plugin.js', 'index.js'] })) {
        const location = join(relativeDir, path.substring(pluginDir.length).replace('.js', ''));

        try {
            let pluginFile = require(location);
            if (!pluginFile) {
                continue;
            }

            if (pluginFile.default) {
                pluginFile = pluginFile.default;
            }

            const plugin = pluginFile as ContentPlugin;
            if (!plugin.pluginId) {
                logger.error(`Error loading plugin: Plugin ID not provided for .plugin file at ${path}`);
                continue;
            }

            if (plugins.find(loadedPlugin => loadedPlugin.pluginId === plugin.pluginId)) {
                logger.error(`Error loading plugin: Duplicate plugin ID ${plugin.pluginId} at ${path}`);
                continue;
            }

            plugins.push(plugin);
        } catch (error) {
            logger.error(`Error loading plugin file at ${location}:`);
            logger.error(error);
        }
    }

    for (const mod of mods) {
        const { dir, suffix } = modHookFiles(mod, modsBuildDir);
        if (!existsSync(dir)) {
            throw new Error(`The mod ${mod.namespace} has hooks, but ${dir} is not there: run npm run build.`);
        }
        for await (const path of getFiles(dir, { type: 'whitelist', list: [suffix] })) {
            let pluginFile = require(resolve(path));
            pluginFile = pluginFile?.default ?? pluginFile;
            const plugin = pluginFile as ContentPlugin;
            if (!plugin?.pluginId?.startsWith(`${mod.namespace}:`)) {
                throw new Error(`The mod ${mod.namespace}'s hook file ${path} has no plugin id in its namespace (${mod.namespace}:…).`);
            }
            if (plugins.find(loadedPlugin => loadedPlugin.pluginId === plugin.pluginId)) {
                throw new Error(`The mod ${mod.namespace} has two plugins with the id ${plugin.pluginId}.`);
            }
            plugins.push(plugin);
        }
    }

    return plugins;
}
