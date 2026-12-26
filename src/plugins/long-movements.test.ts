import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Js5Store } from '@engine/cache/js5';
import { type SequenceDefinition, decodeSequenceFile } from '@engine/cache/sequence-codec';
import ts from 'typescript';

/**
 * A movement that holds its last picture, or goes round, stays on a player until something ends it: a script's null, or another of at
 * least its priority. The spring of the Rogues' Den (2239) holds a picture with the body far under the ground, and whoever was thrown out by it was
 * not to be seen for minutes. So each one our code names needs its end written down here, looked up where it is played.
 */
const LONG_TICKS = 25;
const CYCLES_A_TICK = 30;
/** What the client takes for a sequence without the field. */
const LOOPS_BY_DEFAULT = 99;
/** `human_ready`: whatever moves the same skeleton can be played on a player. */
const HUMAN = 808;

const ENDED_AS_THEY_LAND = 'the way there ends it as they land, or when it is broken off';
const ARENA_WAY = 'the next piece of the way across, and the last or the fall after them';
const MAZE_OUT = 'putOut (maze-run.ts), whatever has them thrown out';
const CUTSCENE = "a cutscene's actor, who goes with it";
const STANCE = 'not played: a stance, taken back at the end of the ride';
const NOT_ON_A_PLAYER = 'an NPC or an object plays it';

const ENDS: Record<string, Record<number, string>> = {
    'engine/world/config/animation-ids.ts': { 714: ENDED_AS_THEY_LAND, 2304: 'played by nobody' },
    'plugins/buttons/teleother.plugin.ts': { 1816: ENDED_AS_THEY_LAND },
    'plugins/combat/core/death.ts': { 836: 'player-death.plugin.ts, as they stand again' },
    'plugins/combat/wall-beast.plugin.ts': { 1810: 'its letting go, three ticks on' },
    'plugins/minigames/games-room/match.ts': { 1354: 'the match, as they get up from the board' },
    'plugins/minigames/rogues-maze/maze-traps.ts': { 1113: MAZE_OUT, 2239: MAZE_OUT, 2241: MAZE_OUT, 2242: MAZE_OUT },
    'plugins/minigames/rogues-maze/maze-ways.plugin.ts': {
        1117: ARENA_WAY,
        1118: ARENA_WAY,
        1119: MAZE_OUT,
        1121: ARENA_WAY,
        1122: ARENA_WAY,
        1123: MAZE_OUT,
    },
    'plugins/npcs/draynor/bank-robbery/market-fight.ts': { 836: CUTSCENE },
    'plugins/npcs/draynor/bank-robbery/tape.ts': { 836: CUTSCENE, 1816: CUTSCENE },
    'plugins/objects/levers/lever-teleport.ts': { 714: ENDED_AS_THEY_LAND },
    'plugins/objects/obelisks/wilderness-obelisks.ts': { 3945: ENDED_AS_THEY_LAND },
    'plugins/quests/demon-slayer/prysin.ts': { 4597: NOT_ON_A_PLAYER },
    'plugins/quests/romeo-and-juliet/cadava-potion.ts': { 836: 'the script, as they come to' },
    'plugins/quests/romeo-and-juliet/cutscenes.ts': { 836: CUTSCENE },
    'plugins/quests/vampire-slayer/coffin.ts': { 3114: NOT_ON_A_PLAYER },
    'plugins/skills/agility/brimhaven-arena-obstacles.plugin.ts': {
        1105: 'null, as they drop below',
        1117: ARENA_WAY,
        1118: ARENA_WAY,
        1119: 'null, as they drop below',
        1121: ARENA_WAY,
        1122: ARENA_WAY,
        1123: 'null, as they drop below',
    },
    'plugins/skills/agility/shortcut-moves.ts': { 740: 'the two shortcuts that play it, as they are down' },
    'plugins/skills/agility/werewolf-course.plugin.ts': { 1602: 'the script, as they land (OSRS recording 1858, t16005)' },
    'plugins/skills/runecrafting/abyss-teleport.plugin.ts': { 1816: ENDED_AS_THEY_LAND },
    'plugins/skills/thieving/rogues-den.plugin.ts': { 1113: 'the script, as the spikes go down' },
    'plugins/skills/woodcutting/canoes/canoes.constants.ts': { 3302: 'the ride, as it is over' },
    'plugins/travel/magic-carpets.ts': { 2261: STANCE },
    'plugins/world/mage-arena/kolodion.ts': { 714: 'the script, as they land; and Kolodion himself, who goes' },
};

/** The names a movement's number goes by in our code: its own, or that of what it stands in. */
const NAMES_A_MOVEMENT = /seq|anim|moves|hand_over|other_way|handholds|fall|swing|grab|^hold$|release|death/i;
/** What a cutscene's script calls to have an actor move. */
const MOVES_AN_ACTOR = /^anim$/;

const SOURCE = join(__dirname, '..');
const sourcesIn = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
            return sourcesIn(path);
        }
        return entry.name.endsWith('.ts') && !entry.name.includes('.test.') && !entry.name.startsWith('_') ? [path] : [];
    });

const nameOf = (node: ts.Node): string => {
    if (
        (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node) || ts.isParameter(node)) &&
        node.name
    ) {
        return node.name.getText();
    }
    return ts.isEnumDeclaration(node) || ts.isEnumMember(node) ? node.name.getText() : '';
};

const namesAMovement = (literal: ts.NumericLiteral): boolean => {
    for (let node: ts.Node = literal.parent; node; node = node.parent) {
        if (NAMES_A_MOVEMENT.test(nameOf(node)) || (ts.isCallExpression(node) && MOVES_AN_ACTOR.test(node.expression.getText()))) {
            return true;
        }
    }
    return false;
};

const cyclesOf = ({ frames = [], frameStep = 0, maxLoops = LOOPS_BY_DEFAULT }: SequenceDefinition): number => {
    const sum = (some: { length: number }[]) => some.reduce((all, { length }) => all + length, 0);
    const again = frameStep > 0 && frameStep <= frames.length ? (maxLoops - 1) * sum(frames.slice(-frameStep)) : 0;
    return sum(frames) + again;
};

describe('a movement that does not end by itself', () => {
    const store = Js5Store.open('cache');
    const sequences = store.groupFiles(2, 12);
    const groups = new Map<number, Map<number, Buffer>>();
    /** The skeleton a frame moves, which its file begins with. */
    const skeletonOf = (frame: number): number | undefined => {
        const group = frame >> 16;
        if (!groups.has(group)) {
            groups.set(group, store.groupFiles(0, group));
        }
        return groups
            .get(group)!
            .get(frame & 0xffff)
            ?.readUInt16BE(0);
    };
    const sequence = (id: number): SequenceDefinition => decodeSequenceFile(id, sequences.get(id)!, '435');
    const human = skeletonOf(sequence(HUMAN).frames![0].frame);
    const isLong = (id: number): boolean => {
        if (!sequences.has(id)) {
            return false;
        }
        const one = sequence(id);
        // With a priority of 1 it gives way to the player's first step
        return (
            !!one.frames?.length &&
            one.priority !== 1 &&
            cyclesOf(one) >= LONG_TICKS * CYCLES_A_TICK &&
            skeletonOf(one.frames[0].frame) === human
        );
    };

    it('has its end written down wherever our code names one', () => {
        const named: Record<string, number[]> = {};
        for (const path of [...sourcesIn(join(SOURCE, 'plugins')), ...sourcesIn(join(SOURCE, 'engine'))]) {
            const file = relative(SOURCE, path);
            const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
            const found = new Set<number>();
            const look = (node: ts.Node): void => {
                if (ts.isNumericLiteral(node) && isLong(Number(node.text)) && namesAMovement(node)) {
                    found.add(Number(node.text));
                }
                ts.forEachChild(node, look);
            };
            look(source);
            if (found.size > 0) {
                named[file] = [...found].sort((a, b) => a - b);
            }
        }
        const written = Object.fromEntries(Object.entries(ENDS).map(([file, ends]) => [file, Object.keys(ends).map(Number)]));
        expect(named).toEqual(written);
    });

    it("knows the spring of the Rogues' Den for one, and a wave of the hand for none", () => {
        expect([isLong(2239), isLong(863)]).toEqual([true, false]);
    });
});
