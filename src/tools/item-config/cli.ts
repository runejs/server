import type { ItemConfiguration } from '@engine/config/item-config';
import { outputStream } from './output';
import { ItemConfigTool } from './tool';

/**
 * The command line face of the item-config tool. Every command prints one JSON document, so a script or an agent
 * can read the result without parsing prose.
 *
 *   items search <name or id> [--limit N]         cache items by name, with the keys that configure them
 *   items wiki <name> [--limit N]                 wiki items by name, marking which the cache has
 *   items inspect <id or key> [--wiki]            cache record, file entry, loader result, optionally the wiki record
 *   items draft <id> [--key rs:x] [--extends rs:preset]
 *   items write --file <path.json> --key rs:x (--config '<json>' | --stdin) [--preset] [--replace]
 *   items rename <rs:old> <rs:new> [--file <path.json>]  new key, same id; derived keys and references follow
 *   items fold-additions <item-additions.json>  makes items added live (pulled from the host) committed item data
 *   items fold-edits <item-edits.json>  writes live edits (pulled from the host) into the item configs
 *   items validate
 *   items import-cache                             one-time: move the 435 cache's items into config and seed the registry
 *   items presets
 *   items files
 */

const USAGE = `usage: items <search|wiki|inspect|draft|write|validate|presets|files> ...
  search <name or id> [--limit N]
  wiki <name> [--limit N]
  inspect <id or key> [--wiki]
  draft <id> [--key rs:x] [--extends rs:preset[,rs:other]]
  write --file <path.json> --key rs:x (--config '<json>' | --stdin) [--preset] [--replace]
  rename <rs:old> <rs:new> [--file <path.json>]
  fold-additions <item-additions.json>
  fold-edits <item-edits.json>
  validate
  import-cache
  presets
  files
options: --root <server dir> (default: cwd)  --cache <cache dir> (default: <root>/cache)`;

interface Parsed {
    command: string | undefined;
    positional: string[];
    flags: Record<string, string | true>;
}

export const parseArgs = (argv: string[]): Parsed => {
    const [command, ...rest] = argv;
    const positional: string[] = [];
    const flags: Record<string, string | true> = {};
    for (let index = 0; index < rest.length; index++) {
        const arg = rest[index];
        if (arg.startsWith('--')) {
            const name = arg.slice(2);
            const next = rest[index + 1];
            if (next !== undefined && !next.startsWith('--')) {
                flags[name] = next;
                index++;
            } else {
                flags[name] = true;
            }
        } else {
            positional.push(arg);
        }
    }
    return { command, positional, flags };
};

const text = (flags: Parsed['flags'], name: string): string | undefined => {
    const value = flags[name];
    return typeof value === 'string' ? value : undefined;
};

const itemRef = (value: string): number | string => (/^\d+$/.test(value) ? Number(value) : value);

const readStdin = (): Promise<string> =>
    new Promise((resolve, reject) => {
        let data = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', chunk => {
            data += chunk;
        });
        process.stdin.on('end', () => resolve(data));
        process.stdin.on('error', reject);
    });

export const run = async (argv: string[]): Promise<unknown> => {
    const { command, positional, flags } = parseArgs(argv);
    const tool = new ItemConfigTool({ serverRoot: text(flags, 'root') ?? process.cwd(), cacheDir: text(flags, 'cache') });
    const limit = text(flags, 'limit') ? Number(text(flags, 'limit')) : undefined;

    switch (command) {
        case 'search':
            if (!positional[0]) {
                throw new Error('search needs a name or id.');
            }
            return await tool.search(positional.join(' '), limit);
        case 'wiki':
            if (!positional[0]) {
                throw new Error('wiki needs a name.');
            }
            return tool.searchWiki(positional.join(' '), limit);
        case 'inspect':
            if (!positional[0]) {
                throw new Error('inspect needs an id or key.');
            }
            return tool.inspect(itemRef(positional[0]), { wiki: flags.wiki === true });
        case 'draft': {
            if (!/^\d+$/.test(positional[0] ?? '')) {
                throw new Error('draft needs a game id.');
            }
            const presets = text(flags, 'extends')?.split(',');
            return tool.draft(Number(positional[0]), {
                key: text(flags, 'key'),
                extends: presets && (presets.length === 1 ? presets[0] : presets),
            });
        }
        case 'write': {
            const file = text(flags, 'file');
            const key = text(flags, 'key');
            if (!file || !key) {
                throw new Error('write needs --file and --key.');
            }
            const source = flags.stdin === true ? await readStdin() : text(flags, 'config');
            if (!source) {
                throw new Error('write needs --config <json> or --stdin.');
            }
            return tool.write({
                file,
                key,
                config: JSON.parse(source) as ItemConfiguration,
                preset: flags.preset === true,
                replace: flags.replace === true,
            });
        }
        case 'rename':
            if (!positional[0] || !positional[1]) {
                throw new Error('rename needs the old and the new key.');
            }
            return tool.rename({ from: positional[0], to: positional[1], file: text(flags, 'file') });
        case 'fold-additions':
            if (!positional[0]) {
                throw new Error('fold-additions needs the additions file (data/quests/dynamic/item-additions.json).');
            }
            return tool.foldAdditions(positional[0]);
        case 'fold-edits':
            if (!positional[0]) {
                throw new Error('fold-edits needs the edits file (data/quests/dynamic/item-edits.json).');
            }
            return tool.foldEdits(positional[0]);
        case 'validate':
            return tool.validate();
        case 'import-cache':
            return tool.importCache();
        case 'presets':
            return tool.presets();
        case 'files':
            return tool.files();
        default:
            throw new Error(USAGE);
    }
};

if (require.main === module) {
    const out = outputStream();
    run(process.argv.slice(2))
        .then(result => {
            out.write(`${JSON.stringify(result, null, 2)}\n`);
        })
        .catch((error: Error) => {
            out.write(`${JSON.stringify({ error: error.message }, null, 2)}\n`);
            process.exitCode = 1;
        });
}
