import { rsCoord } from '@engine/world/actor/player/cutscene/runescript';
import type { Tile } from '@engine/world/actor/player/cutscene/schema';

/**
 * Reads a RuneScript block (a label, a proc, a trigger) in order and lays it out as a cutscene's timeline: the camera
 * calls as steps with RuneScript's own numbers, the script's waits as ticks, its chat as dialogue, and everything else
 * kept as a comment at the tick it happens, for whoever ports the script to finish. Branches are not followed: every
 * line is read in order, the conditions kept as comments, so a branch's camera work is there to keep or to cut.
 *
 * Timing (engine-377): `p_delay(n)` and `delay(n)` hold the script n + 1 ticks; `~forcemove` (agility.rs2) walks the
 * player a tile a tick; chat and boxes wait for the click, as a cutscene's dialogue holds its clock, and the script
 * goes on the tick after.
 */
export type Entry =
    | { at: number; kind: 'camera'; call: string; code: string }
    | { at: number; kind: 'player'; code: string }
    | { at: number; kind: 'dialogue'; who: 'npc' | 'player' | 'text'; text: string }
    | { at: number; kind: 'comment'; text: string };

export interface Conversion {
    block: string;
    entries: Entry[];
    /** How many ticks the block runs, by its waits. */
    length: number;
    /** Camera calls whose coordinate could not be worked out (a value only the running game knows). */
    unresolved: string[];
}

/** The text of one block, from its header (`[label,arena_enter]`) to the next header. */
export const findBlock = (source: string, name: string): string[] | null => {
    const lines = source.split('\n');
    const start = lines.findIndex(line => {
        const header = /^\[([a-z0-9_]+),([^\]]+)\]/.exec(line.trim());
        return header !== null && (header[2] === name || `${header[1]},${header[2]}` === name);
    });
    if (start === -1) {
        return null;
    }
    const end = lines.findIndex((line, index) => index > start && line.startsWith('['));
    return lines.slice(start, end === -1 ? lines.length : end);
};

/** Every block in a script that moves the camera, by its header. */
export const cameraBlocks = (source: string): string[] =>
    source
        .split('\n')
        .map((line, index, lines) => ({ line, index, lines }))
        .filter(({ line }) => /^\[[a-z0-9_]+,[^\]]+\]/.test(line))
        .map(({ line, index, lines }) => {
            const end = lines.findIndex((next, at) => at > index && next.startsWith('['));
            const body = lines.slice(index + 1, end === -1 ? lines.length : end);
            return { header: /^\[([^\]]+)\]/.exec(line)![1], camera: body.some(text => /\bcam_(moveto|lookat|shake|reset)\b/.test(text)) };
        })
        .filter(block => block.camera)
        .map(block => block.header);

/** The arguments of a call, split at the top level: `movecoord(coord, 1, 0, 2), 270` is two. */
const splitArgs = (text: string): string[] => {
    const args: string[] = [];
    let depth = 0;
    let current = '';
    let quoted = false;
    for (const char of text) {
        if (char === '"') {
            quoted = !quoted;
        }
        if (!quoted && char === '(') {
            depth++;
        } else if (!quoted && char === ')') {
            depth--;
        }
        if (!quoted && depth === 0 && char === ',') {
            args.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }
    if (current.trim()) {
        args.push(current.trim());
    }
    return args;
};

/** The arguments of `name(...)` on a line, or null when the line does not call it. */
const callArgs = (line: string, name: string): string[] | null => {
    const match = new RegExp(`(?:^|[^a-z0-9_.])${name.replace('~', '~?')}\\((.*)\\)\\s*;?\\s*$`).exec(line);
    return match ? splitArgs(match[1]) : null;
};

const COORD = /^\d+_\d+_\d+_\d+_\d+$/;

const chebyshev = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** A chat line's text without its chathead mood (`<p,shock>`) and with RuneScript's line breaks as spaces. */
const chatText = (literal: string): string =>
    literal
        .replace(/^"|"$/g, '')
        .replace(/<p,[a-z_]+>/g, '')
        .replace(/\|/g, ' ')
        .trim();

export interface Places {
    /** Where the player stands when the block starts (`coord`), when the porter knows it. */
    player?: Tile;
    /** The object the block is about (`loc_coord`): the clicked door, rock or chest. */
    loc?: Tile;
}

export const convertBlock = (source: string, name: string, places: Places = {}): Conversion | null => {
    const block = findBlock(source, name);
    if (!block) {
        return null;
    }
    const entries: Entry[] = [];
    const unresolved: string[] = [];
    const coords = new Map<string, Tile>();
    let player: Tile | null = places.player ?? null;
    let at = 0;

    /** A coordinate expression, where it can be told without running the game. */
    const tile = (expression: string): Tile | null => {
        const text = expression.trim();
        if (COORD.test(text)) {
            return rsCoord(text);
        }
        if (text === 'coord') {
            return player;
        }
        if (text === 'loc_coord') {
            return places.loc ?? null;
        }
        if (coords.has(text)) {
            return coords.get(text)!;
        }
        const moved = /^movecoord\((.*)\)$/.exec(text);
        if (moved) {
            const [base, dx, dy, dz] = splitArgs(moved[1]);
            const from = tile(base);
            if (from && [dx, dy, dz].every(part => /^-?\d+$/.test(part))) {
                return { x: from.x + Number(dx), y: from.y + Number(dz), level: (from.level ?? 0) + Number(dy) };
            }
        }
        return null;
    };

    const literal = (target: Tile): string => `'${target.level ?? 0}_${target.x >> 6}_${target.y >> 6}_${target.x & 63}_${target.y & 63}'`;

    for (const raw of block.slice(1)) {
        const comment = /\/\/(.*)$/.exec(raw);
        const line = raw.replace(/\/\/.*$/, '').trim();
        if (comment) {
            entries.push({ at, kind: 'comment', text: `script: ${comment[1].trim()}` });
        }
        if (!line) {
            continue;
        }

        const defined = /^def_coord \$([a-z0-9_]+) = (.+);$/.exec(line);
        if (defined) {
            const value = tile(defined[2]);
            if (value) {
                coords.set(`$${defined[1]}`, value);
            }
            entries.push({ at, kind: 'comment', text: line });
            continue;
        }

        const camera = /^(cam_moveto|cam_lookat)\((.*)\);?$/.exec(line);
        if (camera) {
            const [coord, height, rate, rate2] = splitArgs(camera[2]);
            const target = tile(coord);
            const builder = camera[1] === 'cam_moveto' ? 'camMoveTo' : 'camLookAt';
            if (target) {
                entries.push({
                    at,
                    kind: 'camera',
                    call: line,
                    code: `${builder}(${at}, ${literal(target)}, ${height}, ${rate}, ${rate2})`,
                });
            } else {
                unresolved.push(line);
                entries.push({ at, kind: 'comment', text: `${line} (the coordinate is the running game's: work it out)` });
            }
            continue;
        }
        const shake = /^cam_shake\((.*)\);?$/.exec(line);
        if (shake) {
            entries.push({ at, kind: 'camera', call: line, code: `camShake(${at}, ${splitArgs(shake[1]).join(', ')})` });
            continue;
        }
        if (/^cam_reset;?$/.test(line)) {
            entries.push({ at, kind: 'camera', call: line, code: `camReset(${at})` });
            continue;
        }

        const delay = /^(?:p_delay|delay)\((\d+)\);?$/.exec(line);
        if (delay) {
            at += Number(delay[1]) + 1;
            continue;
        }

        const teleport = callArgs(line, 'p_teleport');
        if (teleport && teleport.length === 1) {
            const to = tile(teleport[0]);
            if (to) {
                player = to;
                entries.push({ at, kind: 'player', code: `{ at: ${at}, actor: 'player', teleport: { x: ${to.x}, y: ${to.y} } }` });
                continue;
            }
        }
        const forced = callArgs(line, '~forcemove');
        if (forced && forced.length === 1) {
            const to = tile(forced[0]);
            if (to && player) {
                const ticks = Math.max(1, chebyshev(player, to));
                entries.push({
                    at,
                    kind: 'player',
                    code: `{ at: ${at}, actor: 'player', walk: [{ x: ${to.x}, y: ${to.y} }], ticks: ${ticks} }`,
                });
                player = to;
                at += ticks;
                continue;
            }
        }

        const chat = /^~(chatnpc|chatplayer|mesbox)\((".*")\);?$/.exec(line);
        if (chat) {
            const who = chat[1] === 'chatnpc' ? 'npc' : chat[1] === 'chatplayer' ? 'player' : 'text';
            entries.push({ at, kind: 'dialogue', who, text: chatText(chat[2]) });
            at += 1;
            continue;
        }

        entries.push({ at, kind: 'comment', text: line });
    }

    const lastStep = entries.filter(entry => entry.kind !== 'comment').reduce((last, entry) => Math.max(last, entry.at), 0);
    return { block: block[0].trim(), entries, length: Math.max(at, lastStep + 1), unresolved };
};

const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * The conversion as the start of a TypeScript cutscene: its steps in order, the builders keeping RuneScript's numbers,
 * the rest as comments where they happen. An npc line's speaker is the porter's to name (`actor: 'speaker'`).
 */
export const renderSkeleton = (conversion: Conversion, provenance: string[]): string => {
    const lines = [...provenance.map(text => `// ${text}`), `// ${conversion.block}: ${conversion.length} ticks`, 'steps: ['];
    for (const entry of conversion.entries) {
        switch (entry.kind) {
            case 'camera':
            case 'player':
                lines.push(`    ${entry.code},`);
                break;
            case 'dialogue': {
                const speaker = entry.who === 'npc' ? ", actor: 'speaker'" : '';
                lines.push(`    { at: ${entry.at}, dialogue: [{ who: '${entry.who}'${speaker}, text: ${quote(entry.text)} }] },`);
                break;
            }
            case 'comment':
                lines.push(`    // ${entry.at}: ${entry.text}`);
                break;
        }
    }
    lines.push(`],`, `length: ${conversion.length},`);
    return lines.join('\n');
};
