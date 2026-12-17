import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

/** A multi-way zone's side, in tiles: the game's areas are made of these. */
export const COMBAT_ZONE_SIZE = 8;

/** The zone a tile lies in, as the multi-way sets hold it. */
export const combatZoneKey = (level: number, x: number, y: number): string => `${level}_${x >> 3}_${y >> 3}`;

/**
 * A mod's multi-way area (its config/combat-areas): a rectangle of whole zones, on one level or, with none given,
 * on every level.
 */
export interface ModMultiwayArea {
    name: string;
    x: number;
    y: number;
    width: number;
    height: number;
    level?: number;
}

const LEVELS = [0, 1, 2, 3];

/**
 * The zones every mod's multi-way areas cover; a reason per area that is not whole zones is pushed to `problems`.
 */
export const modMultiwayZones = (sources: { namespace: string; dir: string }[], problems: string[]): Set<string> => {
    const zones = new Set<string>();
    for (const source of sources) {
        for (const file of readdirSync(source.dir)
            .filter(name => name.endsWith('.json'))
            .sort()) {
            const areas = (JSON.parse(readFileSync(join(source.dir, file), 'utf8')) as { multiway?: ModMultiwayArea[] }).multiway ?? [];
            for (const area of areas) {
                const edges = [area.x, area.y, area.width, area.height];
                if (edges.some(edge => !Number.isInteger(edge) || edge % COMBAT_ZONE_SIZE !== 0) || area.width <= 0 || area.height <= 0) {
                    problems.push(
                        `${source.namespace}'s combat areas (${file}): ${area.name} is not whole zones of ${COMBAT_ZONE_SIZE} tiles (x, y, width and height each a multiple of ${COMBAT_ZONE_SIZE})`,
                    );
                    continue;
                }
                for (const level of area.level === undefined ? LEVELS : [area.level]) {
                    for (let x = area.x; x < area.x + area.width; x += COMBAT_ZONE_SIZE) {
                        for (let y = area.y; y < area.y + area.height; y += COMBAT_ZONE_SIZE) {
                            zones.add(combatZoneKey(level, x, y));
                        }
                    }
                }
            }
        }
    }
    return zones;
};
