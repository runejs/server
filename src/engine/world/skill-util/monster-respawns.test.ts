import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { type NpcPresetConfiguration, type NpcServerConfig, resolveNpcExtends } from '@engine/config/npc-config';
import { respawnTicks } from './respawn';

/**
 * Monsters' times are an empty world's, and a full one has them back in half (respawn.ts). OSRS has a full world's, always: what its
 * recordings say, each at least three times, is what 2,000 players bring here.
 */
const NPCS = join(__dirname, '../../../../data/config/npcs');
const files = [NPCS, join(NPCS, 'imported')].flatMap(folder =>
    readdirSync(folder)
        .filter(name => name.endsWith('.json'))
        .map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Record<string, NpcServerConfig>),
);
const presets: NpcPresetConfiguration = Object.assign(
    {},
    ...files.map(file => (file as { presets?: NpcPresetConfiguration }).presets ?? {}),
);
const all: Record<string, NpcServerConfig> = Object.assign({}, ...files);
const timeOf = (key: string): number => resolveNpcExtends(all[key], presets).respawn_time!;

const FULL_WORLD = 2000;

it.each([
    // Lost City's from the start, twice the recorded
    ['rs:cow', 44],
    ['rs:hill_giant', 29],
    ['rs:lesser_demon', 29],
    ['rs:gnome', 59],
    ['rs:tribesman', 49],
    // The recorded itself till 25 December 2026: back in half their time
    ['rs:chicken', 24],
    ['rs:greater_demon', 29],
    ['rs:rabbit', 24],
    ['rs:crawling_hand', 14],
    ['rs:minotaur', 14],
    ['rs:cave_horror', 49],
    // On neither scale
    ['rs:goblin:1769', 34],
    ['rs:kalphite_soldier', 49],
    ['rs:hobgoblin', 34],
    // The Stronghold's own goblin, 16 of 16, and not the God Wars' of the same name and level, gone for 59
    ['rs:goblin:4408', 34],
    ['rs:rat:4415', 29],
    ['rs:mugger', 29],
])('%s is gone for the %d ticks recorded, on a full world', (key, gone) => {
    expect(respawnTicks(timeOf(key), FULL_WORLD)).toBe(gone);
    expect(respawnTicks(timeOf(key), 0)).toBe(2 * gone + 1);
});
