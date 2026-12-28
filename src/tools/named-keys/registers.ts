import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { CACHE_KINDS } from '@engine/config/kind-registries';
import { loadMusicRegionConfigurations } from '@engine/config/music-regions-config';
import { SongRegistry } from '@engine/config/song-registry';
import type { Quest } from '@engine/world/actor/player/quest';
import { JinglesFileSchema, namedGameJingles } from '@engine/world/sound/jingles';
import { levelNames } from '@plugins/minigames/treasure-trails/scrolls';
import { Filestore } from '@runejs/filestore';
import { type Kind, type Named, isKnown, namesIn, namesInData } from './read';

/**
 * A key that no register knows is found by nobody until somebody comes by it. A hound that was to drop `rs:big_bones` threw instead of dying, and its
 * quest could not be ended; a left click on any bank booth asked for `rs:generic_banker`, whom the data had called otherwise for years, and nothing
 * came of it. So every key the plugins name has to be one that is there, and of the kind it is asked for as.
 */
const PLUGINS = join('src', 'plugins');
const filesIn = (folder: string, wanted: RegExp): string[] =>
    readdirSync(folder, { recursive: true, encoding: 'utf-8' })
        .filter(file => wanted.test(file))
        .map(file => join(folder, file));
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const config = (...path: string[]): string => join('data', 'config', ...path);

/** Keys of nothing in a register, and what they are. */
export const OWN: Record<string, string> = {
    'rs:house_combat_room': "an option on players, by its plugin's name for it",
    'rs:house_dungeon_fights': "an option on players, by its plugin's name for it",
    'rs:charge': 'a spell that charge.plugin.ts makes itself',
    'rs:enchant_bolt_*': 'the spell for each kind of bolt, which utility-spells.plugin.ts makes itself',
    'rs:antipoison': 'a potion of any number of doses, which victims.plugin.ts puts behind it',
    'rs:superantipoison': 'a potion of any number of doses, which victims.plugin.ts puts behind it',
    'rs:antidote_plus': 'a potion of any number of doses, which victims.plugin.ts puts behind it',
    'rs:antidote_plus_plus': 'a potion of any number of doses, which victims.plugin.ts puts behind it',
    'rs:relicym_s_balm': 'a potion of any number of doses, which victims.plugin.ts puts behind it',
};

const idsOf = (file: string): string[] => Object.keys(read(config(`${file}.json`)).ids);
const configured = (folder: string): string[] =>
    filesIn(config(folder), /\.json$/)
        .map(read)
        .flatMap(entries => (Array.isArray(entries) ? [] : Object.keys(entries)));
const numbered = (prefix: string, count: number): string[] => Array.from({ length: count }, (_, id) => `${prefix}${id}`);

const quests = (): string[] => {
    const { titled, others } = read(join(PLUGINS, 'quests', 'quests-not-built.json'));
    const built = filesIn(join(PLUGINS, 'quests'), /\.plugin\.ts$/)
        .filter(file => !/dynamic|set-pieces/.test(file))
        .flatMap(
            file => (require(join(__dirname, '..', '..', file.replace(/^src./, '').replace(/\.ts$/, ''))).default.quests ?? []) as Quest[],
        );
    return [...Object.keys(titled), ...Object.keys(others), ...built.map(({ id }) => id)];
};

const specialsIn = (value: unknown): string[] => {
    if (!value || typeof value !== 'object') {
        return [];
    }
    const { special_attack: special } = value as { special_attack?: { key?: string } };
    return [...(special?.key ? [special.key] : []), ...Object.values(value).flatMap(specialsIn)];
};

export type Registers = Record<Kind | 'numbered', Set<string>>;
export const registers = async (): Promise<Registers> => {
    const { objectStore } = new Filestore('cache', { xteas: {} }).configStore;
    const songs = new SongRegistry(
        await loadMusicRegionConfigurations(),
        [],
        join('data', 'music'),
        'cache',
        namedGameJingles(JinglesFileSchema.parse(read(config('music', 'jingles.json')))),
    );
    const inPlugins = filesIn(PLUGINS, /\.ts$/).filter(file => !/\.test\.ts$/.test(file));
    const named = inPlugins.flatMap(file => namesIn(file, readFileSync(file, 'utf8'))).map(({ key }) => key);
    return {
        item: new Set(idsOf('item-registry')),
        npc: new Set([...idsOf('npc-registry'), ...configured('npcs')]),
        object: new Set([
            ...idsOf('object-registry'),
            ...objectStore.decodeObjectStore().flatMap(object => (object ? `rs:object/${object.gameId}` : [])),
        ]),
        sound: new Set(Object.keys(read(config('registry', 'sound-names.json')).names).map(name => `rs:sound/${name}`)),
        // The registry finds a song by its number too, which no list of its keys has
        song: new Set([...named, ...numbered('rs:jingle_', CACHE_KINDS.jingles.native)].filter(key => songs.find(key))),
        quest: new Set(quests()),
        shop: new Set(configured('shops')),
        spell: new Set([
            ...read(config('combat-spells.json')).spells.map(({ key }: { key: string }) => key),
            ...Object.keys(read(config('utility-spells.json')).spells),
        ]),
        table: new Set(Object.keys(read(config('drop-tables.json')).tables)),
        maker: new Set(levelNames.map(level => `rs:clue_scroll_${level}`)),
        special: new Set(
            filesIn(config('items'), /\.json$/)
                .map(read)
                .flatMap(specialsIn),
        ),
        numbered: new Set(
            (['models', 'sequences', 'spotanims', 'sounds', 'varbits', 'varps'] as const).flatMap(kind =>
                numbered(CACHE_KINDS[kind].prefix, CACHE_KINDS[kind].native),
            ),
        ),
    };
};

export interface NamedAt extends Named {
    file: string;
}
export const namedInPlugins = (): NamedAt[] =>
    filesIn(PLUGINS, /\.(ts|json)$/)
        .filter(file => !/\.test\.ts$/.test(file))
        .flatMap(file => {
            const text = readFileSync(file, 'utf8');
            return (file.endsWith('.ts') ? namesIn(file, text) : namesInData(text)).map(each => ({ ...each, file }));
        });

const at = ({ file, line, key }: NamedAt): string => `${file}:${line} ${key}`;

/** With each key that has variations by its bare name too, as `findItem` and `findNpc` take it. */
const withBare = (keys: ReadonlySet<string>): Set<string> =>
    new Set([...keys, ...[...keys].flatMap(key => (key.endsWith(':0') ? key.slice(0, -2) : []))]);

/** Keys that are nowhere, and those of another kind than they are asked for as. */
export const faultsOf = (named: NamedAt[], known: Registers): string[] => {
    const bare = Object.fromEntries(Object.entries(known).map(([kind, keys]) => [kind, withBare(keys)])) as Registers;
    const all = new Set(Object.values(bare).flatMap(keys => [...keys]));
    const asked = new Map<string, boolean>();
    const isIn = (key: string, name: string, keys: ReadonlySet<string>): boolean => {
        const question = `${name} ${key}`;
        if (!asked.has(question)) {
            asked.set(question, isKnown(key, keys));
        }
        return asked.get(question)!;
    };
    return named.flatMap(each => {
        const { key, as, isExact } = each;
        if (key in OWN) {
            return [];
        }
        if (!isIn(key, 'all', all)) {
            return [`${at(each)}: no register has it`];
        }
        const isOfKind =
            !as ||
            (isExact ? isIn(key, `just ${as}`, known[as]) : isIn(key, as, bare[as])) ||
            (as === 'sound' && isIn(key, 'numbered', known.numbered));
        return isOfKind ? [] : [`${at(each)}: asked for as ${as}, and is none`];
    });
};
