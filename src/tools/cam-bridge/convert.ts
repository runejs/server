import { rsCoord } from '@engine/world/actor/player/cutscene/runescript';
import type { Tile } from '@engine/world/actor/player/cutscene/schema';
import { moodEmote } from '@plugins/quests/mesanim';

/**
 * Reads a RuneScript block (a label, a proc, a trigger) in order and lays it out as a cutscene's timeline: the camera
 * calls as steps with RuneScript's own numbers, the script's waits as ticks, its chat as dialogue, and everything else
 * kept as a comment at the tick it happens, for whoever ports the script to finish. Branches are not followed: every
 * line is read in order, the conditions kept as comments, so a branch's camera work is there to keep or to cut. A move
 * or a wait behind an `if` on its own line is not laid out: it is kept as a comment with its condition and listed.
 *
 * Timing (Lost City engine-377): `p_delay(n)`, `world_delay(n)` and `npc_delay(n)` hold the script n + 1 ticks
 * (engine/script/handlers/PlayerOps.ts:379-383, World.ts:550-553, handlers/NpcOps.ts:97-101); `~forcemove` walks the
 * player a tile a tick through walls (content-377 skill_agility/scripts/agility.rs2:18-43, 123-128). Chat waits for
 * the click and the script goes on at once, on the click's own tick (network/game/client/handler/
 * ResumePauseButtonHandler.ts:7-12): a chat takes no tick of the cutscene's clock, which its dialogue holds still. A
 * wait the bridge cannot count (a variable's, `p_arrivedelay`, a choice, an item box) is listed in `unresolved`, and
 * every tick after it is short by it.
 */
export type Entry =
    | { at: number; kind: 'camera'; call: string; code: string }
    | { at: number; kind: 'player'; code: string }
    | { at: number; kind: 'projectile'; code: string }
    | { at: number; kind: 'dialogue'; who: 'npc' | 'player' | 'text'; text: string; emote?: string }
    | { at: number; kind: 'comment'; text: string };

export interface Conversion {
    block: string;
    entries: Entry[];
    /** How many ticks the block runs, by the waits it could count. */
    length: number;
    /**
     * Lines the bridge could not work out, for the porter: camera calls and moves whose coordinate only the running
     * game knows, waits it could not count, moves and waits behind an inline condition.
     */
    unresolved: string[];
    /** The tick of the first wait the bridge could not count: every tick from there on is short by it. */
    short: number | null;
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

/** The arguments of `name(...)` when the line is that call and nothing else, or null. */
const callArgs = (line: string, name: string): string[] | null => {
    const match = new RegExp(`^${name.replace('.', '\\.')}\\((.*)\\)\\s*;?$`).exec(line);
    return match ? splitArgs(match[1]) : null;
};

/**
 * The statement an `if (...)` or an `else` runs on its own line, without braces (`if(coordx(coord) = 2893)
 * p_teleport(...)`), or null when the line is not one: a block's head, or no condition at all.
 */
const inlineStatement = (line: string): string | null => {
    const rest = line.replace(/^\}\s*/, '');
    const plainElse = /^else\s+(?!if\b)(.+)$/.exec(rest);
    if (plainElse) {
        return plainElse[1].startsWith('{') ? null : plainElse[1];
    }
    const head = /^(?:else\s+)?if\s*\(/.exec(rest);
    if (!head) {
        return null;
    }
    let depth = 0;
    let quoted = false;
    for (let i = head[0].length - 1; i < rest.length; i++) {
        const char = rest[i];
        if (char === '"') {
            quoted = !quoted;
        }
        if (quoted) {
            continue;
        }
        if (char === '(') {
            depth++;
        } else if (char === ')' && --depth === 0) {
            const statement = rest.slice(i + 1).trim();
            return statement && !statement.startsWith('{') ? statement : null;
        }
    }
    return null;
};

/** Calls that move the player. */
const MOVES = /(?:^|[^a-z0-9_.~])(?:p_teleport|p_telejump|p_exactmove|p_walk)\(|~forcemove\(/;
/**
 * Calls that hold the script: delays, a forced walk, and the chat, choices and boxes that wait for a click (content-377
 * interface_chat/scripts/chat.rs2).
 */
const WAITS =
    /(?:^|[^a-z0-9_.~])(?:p_delay|world_delay|npc_delay|p_arrivedelay|p_pausebutton|p_countdialog)\b|~\.?(?:forcemove|p_choice\d|chat[a-z_]*|mesbox|objbox|doubleobjbox\d?|multiobj\d|skillmulti\d)\b/;
const CAMERA = /\bcam_(?:moveto|lookat|shake|reset)\b/;
const PROJECTILES = /\bprojanim_map\(|~coord_projectile\(/;

const COORD = /^\d+_\d+_\d+_\d+_\d+$/;
const INT = /^-?\d+$/;

const chebyshev = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * A chat line's text and chathead mood. Only a leading `<p,mood>` is one (Lost City engine-377
 * engine/script/handlers/StringOps.ts:82-87), and `|` is a forced line break (cache/config/FontType.ts:136-152),
 * which our chatbox takes as a newline.
 */
const chatLine = (literal: string): { text: string; mood: string | null } => {
    let text = literal.replace(/^"|"$/g, '');
    const mood = /^<p,([a-z0-9_]+)>/.exec(text);
    if (mood) {
        text = text.slice(mood[0].length);
    }
    return { text: text.replace(/\|/g, '\n').trim(), mood: mood ? mood[1] : null };
};

const STRING = /^"(?:[^"\\]|\\.)*"$/;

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
    // Where the player stands as the script reads, null once a move the bridge cannot follow has taken them elsewhere
    let player: Tile | null = places.player ?? null;
    let at = 0;
    let short: number | null = null;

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
            if (from && [dx, dy, dz].every(part => INT.test(part))) {
                return { x: from.x + Number(dx), y: from.y + Number(dz), level: (from.level ?? 0) + Number(dy) };
            }
        }
        return null;
    };

    const literal = (target: Tile): string => `'${target.level ?? 0}_${target.x >> 6}_${target.y >> 6}_${target.x & 63}_${target.y & 63}'`;
    const tileCode = (target: Tile): string => `{ x: ${target.x}, y: ${target.y}, level: ${target.level ?? 0} }`;
    const comment = (text: string) => entries.push({ at, kind: 'comment', text });
    /** A line the porter has to work out, kept as a comment at its tick that says why. */
    const unsure = (line: string, why: string) => {
        unresolved.push(line);
        comment(`${line} (${why})`);
    };
    /** A wait the bridge cannot count: everything after it comes too early by it. */
    const uncounted = (line: string, why: string) => {
        short ??= at;
        unsure(line, `${why}: a wait the bridge cannot count, so every tick from here on is short by it`);
    };

    for (const raw of block.slice(1)) {
        const script = /\/\/(.*)$/.exec(raw);
        const line = raw.replace(/\/\/.*$/, '').trim();
        if (script) {
            comment(`script: ${script[1].trim()}`);
        }
        if (!line) {
            continue;
        }

        // A move, wait, camera call or projectile run only when its condition holds: not laid out, never lost
        const statement = inlineStatement(line);
        if (statement !== null && [MOVES, WAITS, CAMERA, PROJECTILES].some(kind => kind.test(statement))) {
            const notes = ['conditional: it happens only when the condition holds, so it is not laid out'];
            if (MOVES.test(statement)) {
                notes.push('where the player is after it is not known');
                player = null;
            }
            if (WAITS.test(statement)) {
                notes.push('if it waits, every tick from here on is short by it');
                short ??= at;
            }
            unsure(line, notes.join('; '));
            continue;
        }

        const defined = /^def_coord \$([a-z0-9_]+) = (.+);$/.exec(line);
        if (defined) {
            const value = tile(defined[2]);
            if (value) {
                coords.set(`$${defined[1]}`, value);
            }
            comment(line);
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
                unsure(line, "the coordinate is the running game's: work it out");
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

        const delay = /^(p_delay|world_delay|npc_delay)\((.*)\);?$/.exec(line);
        if (delay) {
            if (/^\d+$/.test(delay[2].trim())) {
                at += Number(delay[2]) + 1;
            } else {
                uncounted(line, `${delay[1]} by a value only the running game knows`);
            }
            continue;
        }
        if (/^p_arrivedelay;?$/.test(line)) {
            // engine-377 engine/script/handlers/PlayerOps.ts:362-370
            uncounted(line, 'a tick only if the player moved on this one');
            continue;
        }

        const teleport = callArgs(line, 'p_teleport') ?? callArgs(line, 'p_telejump');
        if (teleport && teleport.length === 1) {
            const to = tile(teleport[0]);
            if (!to) {
                player = null;
                unsure(line, "the coordinate is the running game's: work it out; where the player is after it is not known");
                continue;
            }
            // p_teleport jumps only to another floor or more than 2 tiles away: nearer, the client walks the player
            // there (engine-377 engine/entity/PathingEntity.ts:287-335; client Actor.java:467-493). p_telejump always
            // jumps (PathingEntity.ts:281-285).
            const steps = line.startsWith('p_teleport') && player && (player.level ?? 0) === (to.level ?? 0) ? chebyshev(player, to) : 0;
            if (steps === 1 || steps === 2) {
                const pace = steps === 1 ? 'walk' : 'run';
                entries.push({
                    at,
                    kind: 'player',
                    code: `{ at: ${at}, actor: 'player', ${pace}: [{ x: ${to.x}, y: ${to.y} }], ticks: 1, forced: true }`,
                });
            } else {
                entries.push({ at, kind: 'player', code: `{ at: ${at}, actor: 'player', teleport: ${tileCode(to)} }` });
            }
            player = to;
            continue;
        }
        const exact = callArgs(line, 'p_exactmove');
        if (exact && exact.length === 5) {
            // The player is put on the end tile at once, on their own floor (engine-377 engine/entity/Player.ts:2108-2109)
            const to = tile(exact[1]);
            player = to ? { ...to, level: player?.level ?? to.level } : null;
            comment(`${line} (the player stands on its end tile at once; its cycles are 30 to an exactMove step's tick)`);
            continue;
        }
        if (callArgs(line, 'p_walk')) {
            player = null;
            comment(
                `${line} (the player walks the map's path there; the bridge does not follow it, so where they are after it is not known)`,
            );
            continue;
        }
        const forced = callArgs(line, '~forcemove');
        if (forced && forced.length === 1) {
            const to = tile(forced[0]);
            if (to && player) {
                const ticks = chebyshev(player, to);
                if (ticks === 0) {
                    // agility_walk returns at once when there is nowhere to go (agility.rs2:19-22)
                    comment(`${line} (the player is already there: no move, no wait)`);
                } else {
                    entries.push({
                        at,
                        kind: 'player',
                        code: `{ at: ${at}, actor: 'player', walk: [{ x: ${to.x}, y: ${to.y} }], ticks: ${ticks}, forced: true }`,
                    });
                }
                player = to;
                at += ticks;
            } else {
                uncounted(line, to ? 'where the player starts it is not known' : "the coordinate is the running game's");
                player = to;
            }
            continue;
        }

        const projectile = callArgs(line, 'projanim_map') ?? callArgs(line, '~coord_projectile');
        if (projectile && projectile.length === (line.startsWith('projanim_map') ? 9 : 10)) {
            const laid = projectileStep(line.startsWith('projanim_map'), projectile, tile);
            if (typeof laid === 'string') {
                unsure(line, laid);
            } else {
                if (laid.unsure.length !== 0) {
                    unsure(line, laid.unsure.join('; '));
                }
                entries.push({ at, kind: 'projectile', code: `{ at: ${at}, projectile: ${laid.code} }` });
            }
            continue;
        }

        const chat = /^~(\.?chatnpc|\.?chatnpcrange|\.?chatnpcnoturn|chatplayer|\.?mesbox)\((".*")\);?$/.exec(line);
        const specific = callArgs(line, '~chatnpc_specific');
        const said = chat ? chat[2] : specific && specific.length === 3 ? specific[2] : null;
        if (said !== null && STRING.test(said)) {
            const kind = chat ? chat[1].replace(/^\./, '') : 'chatnpc';
            const who = kind === 'chatplayer' ? 'player' : kind === 'mesbox' ? 'text' : 'npc';
            const { text, mood } = chatLine(said);
            const emote = mood !== null && who !== 'text' ? moodEmote(mood) : null;
            if (mood !== null && who !== 'text' && emote === null) {
                comment(`<p,${mood}> is no mesanim the bridge knows: the line plays the default face`);
            }
            entries.push({ at, kind: 'dialogue', who, text, ...(emote ? { emote } : {}) });
            continue;
        }

        if (WAITS.test(line)) {
            uncounted(line, 'it waits for a click the bridge has no step for');
            continue;
        }
        if (MOVES.test(line)) {
            player = null;
            unsure(line, 'a move the bridge cannot follow: where the player is after it is not known');
            continue;
        }

        comment(line);
    }

    const lastStep = entries.filter(entry => entry.kind !== 'comment').reduce((last, entry) => Math.max(last, entry.at), 0);
    return { block: block[0].trim(), entries, length: Math.max(at, lastStep + 1), unresolved, short };
};

/**
 * `projanim_map(from, to, spotanim, srcHeight, dstHeight, delay, duration, peak, arc)` (content-377 engine.rs2:74), or
 * `~coord_projectile(from, to, spotanim, startheight, endheight, delay, angle, length, offset, step)`, whose duration
 * is delay + length + distance · step (skill_combat/scripts/projectile.rs2:25-29; `distance` is the larger of the x
 * and z differences, engine-377 engine/CoordGrid.ts:75-80), as a projectile step. A string says why it cannot be one.
 */
const projectileStep = (
    raw: boolean,
    args: string[],
    tile: (expression: string) => Tile | null,
): string | { code: string; unsure: string[] } => {
    const [fromArg, toArg, spotanim, startHeight, endHeight, delay] = args;
    const [peak, arc] = raw ? [args[7], args[8]] : [args[6], args[8]];
    const numbers = raw
        ? [startHeight, endHeight, delay, args[6], peak, arc]
        : [startHeight, endHeight, delay, args[7], peak, arc, args[9]];
    if (!numbers.every(part => INT.test(part))) {
        return "its numbers are the running game's: work them out";
    }
    const unsure: string[] = [];
    const end = (expression: string): string | null => {
        const text = expression.trim();
        if (text === 'coord') {
            return "'player'";
        }
        if (text === 'npc_coord') {
            unsure.push("npc_coord is the NPC the script is about: name its actor in place of 'npc'");
            return "'npc'";
        }
        const at = tile(text);
        return at ? `{ x: ${at.x}, y: ${at.y}, level: ${at.level ?? 0} }` : null;
    };
    const from = end(fromArg);
    const to = end(toArg);
    if (!from || !to) {
        return 'an end is a coordinate only the running game knows: work it out';
    }
    let duration: number;
    if (raw) {
        duration = Number(args[6]);
    } else {
        const step = Number(args[9]);
        const a = tile(fromArg);
        const b = tile(toArg);
        if (step !== 0 && !(a && b)) {
            return 'its flight depends on the distance between ends only the running game knows: work it out';
        }
        duration = Number(delay) + Number(args[7]) + (step === 0 ? 0 : chebyshev(a!, b!) * step);
    }
    let gfx = spotanim;
    if (!INT.test(spotanim)) {
        unsure.push(`${spotanim} is a spotanim's name: put its id`);
        gfx = `'${spotanim}'`;
    }
    return {
        // RuneScript's peak is the step's slope and its arc the step's offset (client Projectile.java:92-101)
        code: `{ from: ${from}, to: ${to}, gfx: ${gfx}, startHeight: ${startHeight}, endHeight: ${endHeight}, delay: ${delay}, duration: ${duration}, slope: ${peak}, offset: ${arc} }`,
        unsure,
    };
};

/** Every block in a script that moves the camera, laid out, each by its full header (`trigger,name`). */
export const convertAll = (source: string): Conversion[] => cameraBlocks(source).map(header => convertBlock(source, header)!);

const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;

/**
 * The conversion as the start of a TypeScript cutscene: its steps in order, the builders keeping RuneScript's numbers,
 * the rest as comments where they happen. An npc line's speaker is the porter's to name (`actor: 'speaker'`). A script
 * has no fade and leaves the player where it put them, so the skeleton says so, rather than the format's defaults.
 */
export const renderSkeleton = (conversion: Conversion, provenance: string[]): string => {
    const lines = [...provenance.map(text => `// ${text}`), `// ${conversion.block}: ${conversion.length} ticks`];
    if (conversion.short !== null) {
        lines.push(`// SHORT: from tick ${conversion.short} on, every tick is early by a wait the bridge could not count (see below)`);
    }
    lines.push('steps: [');
    for (const entry of conversion.entries) {
        switch (entry.kind) {
            case 'camera':
            case 'player':
            case 'projectile':
                lines.push(`    ${entry.code},`);
                break;
            case 'dialogue': {
                const speaker = entry.who === 'npc' ? ", actor: 'speaker'" : '';
                const emote = entry.emote ? `, emote: '${entry.emote}'` : '';
                lines.push(`    { at: ${entry.at}, dialogue: [{ who: '${entry.who}'${speaker}${emote}, text: ${quote(entry.text)} }] },`);
                break;
            }
            case 'comment':
                lines.push(`    // ${entry.at}: ${entry.text}`);
                break;
        }
    }
    lines.push(
        '],',
        `length: ${conversion.length},`,
        '// a script has no fade, and leaves the player where it put them',
        'fade: false,',
        "end: 'stay',",
    );
    return lines.join('\n');
};
