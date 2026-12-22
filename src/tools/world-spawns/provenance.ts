import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { type Placement, type Section, parseSection } from './placements';

/**
 * Where a placement in the source's map came from. NPC and ground-item placements are server data, never in a cache: a
 * source's maps carry Jagex's terrain and scenery (MAP, LOC), but their NPC and OBJ sections are the project's own.
 */
export type Provenance =
    /** Also in the compared map (2004scape's): carried from 2004. */
    | { kind: 'carried' }
    /** Written by one of the source's spawn-list commits (Lost City's "NPC spawns" series): dated findings, no source per spawn. */
    | { kind: 'spawn-list'; commit: string; summary: string }
    /** Written by a content change (a quest, a minigame): community work; `tagged` when it is marked as the revision's own. */
    | { kind: 'community'; commit: string; summary: string; author: string; tagged: boolean };

export interface BlamedCommit {
    commit: string;
    author: string;
    summary: string;
}

/**
 * A commit's kind: the project's spawn list (its "NPC spawns" series, and the history plumbing that carries it: the
 * first import, a sort), by what it says it is; community content otherwise (a pull request, a quest, a feature).
 */
export const provenanceOf = ({ commit, author, summary }: BlamedCommit): Provenance =>
    (/\bspawn(s| list)\b/i.test(summary) || /branch history|sort spawns/i.test(summary)) && !/#\d+/.test(summary)
        ? { kind: 'spawn-list', commit, summary }
        : { kind: 'community', commit, summary, author, tagged: /\((?:\d+)\)|\[(?:\d+)\]/.test(summary) };

const placementKey = ({ id, x, y, level }: { id: number; x: number; y: number; level: number }): string => `${id}@${x},${y},${level}`;

/**
 * Which commit last wrote each line of a map square's section (NPC unless asked) (`git blame -M`, so lines moved within the file, as a sort
 * moves them, keep their author), by placement.
 */
export const blameSquare = (
    repo: string,
    mapFile: string,
    squareX: number,
    squareY: number,
    section: Section = 'NPC',
): Map<string, BlamedCommit> => {
    const out = execFileSync('git', ['-C', repo, 'blame', '-M', '--line-porcelain', '--', mapFile], {
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
    });
    const blamed = new Map<string, BlamedCommit>();
    let commit = '';
    let author = '';
    let summary = '';
    let inSection = false;
    for (const line of out.split('\n')) {
        const header = line.match(/^([0-9a-f]{40}) \d+ \d+/);
        if (header) {
            commit = header[1].slice(0, 9);
        } else if (line.startsWith('author ')) {
            author = line.slice(7);
        } else if (line.startsWith('summary ')) {
            summary = line.slice(8);
        } else if (line.startsWith('\t')) {
            const content = line.slice(1);
            if (content.startsWith('====')) {
                inSection = content.startsWith(`==== ${section}`);
                continue;
            }
            if (inSection) {
                for (const placement of parseSection(`==== ${section} ====\n${content}`, section, squareX, squareY)) {
                    blamed.set(placementKey(placement), { commit, author, summary });
                }
            }
        }
    }
    return blamed;
};

/**
 * Every placement's provenance: carried where the compared map has it, otherwise the commit that wrote it. Without a
 * git checkout of the source, null.
 */
export const provenances = (
    source: string,
    compare: string | undefined,
    placements: Placement[],
    section: Section = 'NPC',
): Map<string, Provenance> | null => {
    try {
        execFileSync('git', ['-C', source, 'rev-parse', '--git-dir'], { stdio: 'ignore' });
    } catch {
        return null;
    }
    const carried = new Set<string>();
    const squares = new Set(placements.map(placement => placement.square));
    for (const square of squares) {
        const [sx, sy] = square.split('_').map(Number);
        const old = compare && join(compare, 'maps', `m${square}.jm2`);
        if (old && existsSync(old)) {
            for (const placement of parseSection(readFileSync(old, 'utf8'), section, sx, sy)) {
                carried.add(placementKey(placement));
            }
        }
    }
    const result = new Map<string, Provenance>();
    for (const square of squares) {
        const [sx, sy] = square.split('_').map(Number);
        const blamed = blameSquare(source, join('maps', `m${square}.jm2`), sx, sy, section);
        for (const placement of placements.filter(p => p.square === square)) {
            const key = placementKey(placement);
            const by = blamed.get(key);
            result.set(key, carried.has(key) ? { kind: 'carried' } : by ? provenanceOf(by) : { kind: 'carried' });
        }
    }
    return result;
};

export { placementKey };
