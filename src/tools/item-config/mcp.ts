import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import type { ItemConfiguration } from '@engine/config/item-config';
import { outputStream } from './output';
import { ItemConfigTool } from './tool';

/**
 * The MCP face of the item-config tool: one tool per method on ItemConfigTool. Logic belongs in the tool, not here,
 * so the CLI and this server never disagree.
 *
 * The server's logger writes to descriptor 1, which is the transport's channel, so this process expects its real
 * stdout on descriptor 3 (`node mcp.js 3>&1 1>&2`) and falls back to stdout when it is not.
 */

/** Takes no promise: one would be sent as {}. */
const json = <T>(value: T extends Promise<unknown> ? never : T) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
});

export const createItemConfigServer = (tool: ItemConfigTool): McpServer => {
    const server = new McpServer({ name: 'runejs-items', version: '0.1.0' });

    server.registerTool(
        'item_search',
        {
            description:
                'Find configured items by name or key (substring or regular expression) or by id. Each hit names the key, the id the registry gives it, and its file.',
            inputSchema: { query: z.string(), limit: z.number().int().min(1).max(200).optional() },
        },
        async ({ query, limit }) => json(await tool.search(query, limit)),
    );

    server.registerTool(
        'item_wiki_search',
        {
            description: 'Find items in the OSRS wiki database by name, marking which ids are configured items here.',
            inputSchema: { query: z.string(), limit: z.number().int().min(1).max(200).optional() },
        },
        async ({ query, limit }) => json(await tool.searchWiki(query, limit)),
    );

    server.registerTool(
        'item_inspect',
        {
            description:
                'Everything known about one item: its id and client-facing facts from its cache block, the config entry and its file, what the loader resolves it to after presets and variations, and optionally the wiki record.',
            inputSchema: { item: z.union([z.number().int(), z.string()]), wiki: z.boolean().optional() },
        },
        async ({ item, wiki }) => json(await tool.inspect(item, { wiki })),
    );

    server.registerTool(
        'item_draft',
        {
            description:
                'Draft the config for an id from the wiki database, starting from the entry that already has the id (keeping its cache block) and following data/config/items/EQUIPMENT.md, with notes on what a person still has to decide. Review the notes before writing.',
            inputSchema: {
                id: z.number().int(),
                key: z.string().optional(),
                extends: z.union([z.string(), z.array(z.string())]).optional(),
            },
        },
        async ({ id, key, extends: presets }) => json(await tool.draft(id, { key, extends: presets })),
    );

    server.registerTool(
        'item_write',
        {
            description:
                'Write one item or preset into a file under data/config/items (path relative to that folder). An item needs a cache block. Refuses a key already in use unless told to replace it.',
            inputSchema: {
                file: z.string(),
                key: z.string(),
                config: z.record(z.string(), z.unknown()),
                preset: z.boolean().optional(),
                replace: z.boolean().optional(),
            },
        },
        async ({ file, key, config, preset, replace }) =>
            json(tool.write({ file, key, config: config as ItemConfiguration, preset, replace })),
    );

    server.registerTool(
        'item_rename',
        {
            description:
                'Give an item a new key, keeping its id: the registry, its derived keys (notes, stack sizes, variations) and stack_variants references follow, and the entry can move to another file. Code, shops and other configs that name the old key are not changed.',
            inputSchema: { from: z.string(), to: z.string(), file: z.string().optional() },
        },
        async ({ from, to, file }) => json(tool.rename({ from, to, file })),
    );

    server.registerTool(
        'item_validate',
        {
            description:
                'Check every item config file: duplicate keys, items without a cache block, cache blocks that name unconfigured items, keys not yet in the registry, unknown presets, slots, types, skills, weapon styles and animation keys.',
            inputSchema: {},
        },
        async () => json(tool.validate()),
    );

    server.registerTool(
        'item_presets',
        { description: 'List every preset with its file, its content and the items that extend it.', inputSchema: {} },
        async () => json(tool.presets()),
    );

    server.registerTool(
        'item_files',
        { description: 'List the config files with how many items and presets each holds.', inputSchema: {} },
        async () => json(tool.files()),
    );

    return server;
};

if (require.main === module) {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
        process.on(signal, () => process.exit(0));
    }
    const tool = new ItemConfigTool({ serverRoot: process.cwd(), cacheDir: process.env.RUNEJS_CACHE_DIR });
    createItemConfigServer(tool)
        .connect(new StdioServerTransport(process.stdin, outputStream()))
        .catch(error => {
            process.stderr.write(`${error?.stack || error}\n`);
            process.exit(1);
        });
}
