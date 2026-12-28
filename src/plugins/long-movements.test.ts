import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Js5Store } from '@engine/cache/js5';
import { type SequenceDefinition, decodeSequenceFile } from '@engine/cache/sequence-codec';
import ts from 'typescript';

/**
 * A movement that holds its last picture, or goes round, stays on a player until something ends it: a script's null, or another of at
 * least its priority. The spring of the Rogues' Den (2239) holds a picture with the body thrown far up out of sight, and whoever was thrown out by
 * it was not to be seen for minutes. So each one our code names needs its end written down here, looked up where it is played.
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
const THE_RAISED_FALL = "none: one of Malignius's dead falls, and is gone in smoke three ticks on";
const UP_FROM_THE_BOARD = 'the match (standUp), however it ends: won, drawn, resigned, the window closed, carried off';
const NOT_ON_A_PLAYER = 'an NPC or an object plays it';

const ENDS: Record<string, Record<number, string>> = {
    'engine/world/config/animation-ids.ts': { 714: ENDED_AS_THEY_LAND, 2304: 'played by nobody' },
    'plugins/buttons/teleother.plugin.ts': { 1816: ENDED_AS_THEY_LAND },
    'plugins/combat/core/death.ts': { 836: 'player-death.plugin.ts, as they stand again' },
    'plugins/combat/wall-beast.plugin.ts': { 1810: 'its letting go, three ticks on' },
    'plugins/items/toys.plugin.ts': { 1902: 'spun again, put down or fallen, two ticks on' },
    'plugins/minigames/games-room/match.ts': {
        1351: UP_FROM_THE_BOARD,
        1352: UP_FROM_THE_BOARD,
        1353: UP_FROM_THE_BOARD,
        1354: UP_FROM_THE_BOARD,
    },
    'plugins/minigames/rogues-maze/maze-traps.ts': { 1113: MAZE_OUT, 2239: MAZE_OUT, 2241: MAZE_OUT, 2242: MAZE_OUT },
    'plugins/minigames/rogues-maze/maze-ways.plugin.ts': {
        1117: ARENA_WAY,
        1118: ARENA_WAY,
        1119: MAZE_OUT,
        1121: ARENA_WAY,
        1122: ARENA_WAY,
        1123: MAZE_OUT,
    },
    'plugins/npcs/port-sarim/malignius/necromancy.ts': { 836: THE_RAISED_FALL },
    'plugins/npcs/draynor/bank-robbery/market-fight.ts': { 836: CUTSCENE },
    'plugins/npcs/draynor/bank-robbery/tape.ts': { 836: CUTSCENE, 1816: CUTSCENE },
    'plugins/objects/levers/lever-teleport.ts': { 714: ENDED_AS_THEY_LAND },
    'plugins/objects/obelisks/wilderness-obelisks.ts': { 3945: ENDED_AS_THEY_LAND },
    'plugins/quests/black-knights-fortress/potion.ts': { 4195: 'the listening itself, two ticks on, which a step ends' },
    'plugins/quests/demon-slayer/prysin.ts': { 4597: NOT_ON_A_PLAYER },
    'plugins/quests/demon-slayer/set-pieces/delrith.ts': { 4617: CUTSCENE },
    'plugins/quests/romeo-and-juliet/cadava-potion.ts': { 836: 'the script, as they come to' },
    'plugins/quests/romeo-and-juliet/cutscenes.ts': { 836: CUTSCENE },
    'plugins/quests/shadow-of-the-storm/ritual.ts': {
        2724: 'no movement: a tile the camera stands on',
        2726: 'no movement: a tile the camera stands on',
    },
    'plugins/quests/shadow-of-the-storm/scenes.ts': { 836: CUTSCENE, 2888: CUTSCENE },
    'plugins/quests/shilo-village/mound.ts': { 831: 'the script, as the fissure is open' },
    'plugins/quests/the-restless-ghost/animations.ts': { 4018: NOT_ON_A_PLAYER },
    'plugins/quests/the-tourist-trap/escape.ts': {
        3039: 'no movement: a tile outside the camp',
        5043: 'the climb itself, as they stand on the cliff',
    },
    'plugins/quests/the-tourist-trap/works.ts': { 5051: 'the barrel set down, a tick later' },
    'plugins/quests/underground-pass/grid.ts': { 836: 'the script, a tick after the spikes' },
    'plugins/quests/vampire-slayer/coffin.ts': { 3114: NOT_ON_A_PLAYER },
    'plugins/random-events/core/knock-out.ts': { 2304: 'the script, as they wake up' },
    'plugins/random-events/core/rooms.ts': { 714: NOT_ON_A_PLAYER },
    'plugins/random-events/core/visitors.ts': { 714: NOT_ON_A_PLAYER },
    'plugins/random-events/quiz-master.plugin.ts': { 2378: 'goBack (rooms.ts), whatever takes them out of the room' },
    'plugins/skills/agility/agility-pyramid.plugin.ts': { 740: 'the script, as they are up' },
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
    'plugins/skills/agility/shortcuts.plugin.ts': { 2589: 'the next piece of the way through, a tick on' },
    'plugins/skills/agility/werewolf-course.plugin.ts': { 1602: 'the script, as they land (OSRS recording 1858, t16005)' },
    'plugins/skills/runecrafting/abyss-teleport.plugin.ts': { 1816: ENDED_AS_THEY_LAND },
    'plugins/skills/thieving/ham-members.plugin.ts': { 837: 'the script, as they wake up' },
    'plugins/skills/thieving/rogues-den.plugin.ts': { 1113: 'the script, as the spikes go down' },
    'plugins/skills/woodcutting/canoes/canoes.constants.ts': { 3302: 'the ride, as it is over' },
    'plugins/travel/magic-carpets.ts': { 2261: STANCE },
    'plugins/world/mage-arena/gods.plugin.ts': { 804: 'the script, as they land' },
    'plugins/world/mage-arena/kolodion.ts': { 714: 'the script, as they land; and Kolodion himself, who goes' },
    'plugins/world/party-room/megan.plugin.ts': { 784: 'itself: a dance of 36 ticks, danced once' },
    'plugins/world/party-room/party-pete.plugin.ts': { 784: NOT_ON_A_PLAYER },
};

/**
 * A monster's movement that counts for more than its blows and lasts two ticks or longer hides the first of them: a client leaves it for
 * none that counts for less, not even as the monster changes its form. The ghosts of the Haunted Mine struck twice, and the Kalphite Queen
 * rose and struck for half a minute, with nothing of it to be seen. So here stands of each what ends it before anything else is to be seen.
 */
const BLOWS_COUNT_FOR = 6;
const HIDES_A_BLOW_TICKS = 2;
/** Below it such a movement is some monster's death, which its config names; in our code so small a number is a time or a tile's. */
const FIRST_THAT_IS_NO_DEATH = 100;
const ENDS_OF_MONSTERS: Record<string, Record<number, string>> = {
    'plugins/items/wind-up-toys.plugin.ts': { 3714: 'none: the toy has fallen over, and lies there until it goes' },
    'plugins/minigames/pest-control/creatures.ts': { 3888: 'none: a splatter bursts, and is dead' },
    'plugins/npcs/draynor/bank-robbery/tape.ts': { 156: 'no movement: a tick of the tape' },
    'plugins/npcs/port-sarim/malignius/necromancy.ts': { 126: THE_RAISED_FALL, 263: THE_RAISED_FALL, 302: THE_RAISED_FALL },
    'plugins/quests/haunted-mine/dayth.ts': {
        1438: 'as recorded (OSRS 1768, t5979 to t5983): his first call comes over it, and is hidden there too',
        1439: 'the fading in: he has no blow while he is gone, and what he calls goes on without him',
    },
    'plugins/quests/haunted-mine/lift.ts': { 1438: 'a cutscene, whose ghost goes with it', 1439: 'a cutscene, whose ghost goes with it' },
    'plugins/quests/haunted-mine/sleepers.ts': {
        1438: 'getsUp: two ticks on, a tick before the first blow',
        1439: 'the fading in, as it wakes again',
    },
    'plugins/quests/sheep-herder/sheep.ts': { 253: 'none: a poisoned sheep falls, and is gone; it strikes nobody' },
    'plugins/world/kalphite-lair/kalphite-queen.plugin.ts': { 1190: 'the change: to the clients she comes anew' },
};

/** The names a movement's number goes by in our code: its own, or that of what it stands in. */
const NAMES_A_MOVEMENT = /wakes|liesdown|seq|anim|moves|hand_over|other_way|handholds|fall|swing|grab|^hold$|release|death/i;
/** What has somebody move: whatever constant is handed to one of these is a movement, whatever its name. */
const PLAYS = /^(playAnimation|glide)$/;
/** What a cutscene's script calls to have an actor move. */
const MOVES_AN_ACTOR = /^anim$/;
const IS_A_CONSTANT = /^[A-Z]/;
/** What else stands beside a movement in a table of what is played, by itself or with numbers of its own. */
const NAMES_SOMETHING_ELSE = /^(object|graphic|gfx|glow|sound|ticks|delay|height)$/;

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

const calledName = ({ expression }: ts.CallExpression): string =>
    ts.isPropertyAccessExpression(expression) ? expression.name.text : expression.getText();

/** The constants a source hands to what has somebody move, and to a cutscene's `anim`. */
const constantsPlayedIn = (source: ts.SourceFile): Set<string> => {
    const constants = new Set<string>();
    const take = (node: ts.Node): void => {
        if (ts.isIdentifier(node) && IS_A_CONSTANT.test(node.text)) {
            constants.add(node.text);
        }
        if (ts.isConditionalExpression(node)) {
            // What it asks is no movement
            [node.whenTrue, node.whenFalse].forEach(take);
            return;
        }
        ts.forEachChild(node, take);
    };
    const look = (node: ts.Node): void => {
        if (ts.isCallExpression(node) && PLAYS.test(calledName(node))) {
            // Of a glide's arguments only the second is the movement
            (calledName(node) === 'glide' ? node.arguments.slice(1, 2) : node.arguments).forEach(take);
        } else if (ts.isPropertyAssignment(node) && MOVES_AN_ACTOR.test(node.name.getText())) {
            take(node.initializer);
        }
        ts.forEachChild(node, look);
    };
    look(source);
    return constants;
};

/** Whether other files can have it: a constant written `export`. */
const isExported = (node: ts.Node): boolean =>
    ts.isVariableDeclaration(node) &&
    ts.isVariableStatement(node.parent.parent) &&
    node.parent.parent.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) === true;

/** `here`: the constants played in its own file; `anywhere`: in any, which count for an exported one. */
const namesAMovement = (literal: ts.NumericLiteral, here: Set<string>, anywhere: Set<string>): boolean => {
    for (let node: ts.Node = literal.parent; node; node = node.parent) {
        const name = nameOf(node);
        if (NAMES_SOMETHING_ELSE.test(name)) {
            return false;
        }
        const isPlayed = here.has(name) || (isExported(node) && anywhere.has(name));
        if (NAMES_A_MOVEMENT.test(name) || isPlayed || (ts.isCallExpression(node) && MOVES_AN_ACTOR.test(calledName(node)))) {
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

    /** By file, whatever our code names that is `one`. */
    const namedInOurCode = (one: (id: number) => boolean): Record<string, number[]> => {
        const named: Record<string, number[]> = {};
        const sources = [...sourcesIn(join(SOURCE, 'plugins')), ...sourcesIn(join(SOURCE, 'engine'))].map(path =>
            ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true),
        );
        const played = new Map(sources.map(source => [source, constantsPlayedIn(source)]));
        const anywhere = new Set([...played.values()].flatMap(constants => [...constants]));
        for (const source of sources) {
            const found = new Set<number>();
            const look = (node: ts.Node): void => {
                if (ts.isNumericLiteral(node) && one(Number(node.text)) && namesAMovement(node, played.get(source)!, anywhere)) {
                    found.add(Number(node.text));
                }
                ts.forEachChild(node, look);
            };
            look(source);
            if (found.size > 0) {
                named[relative(SOURCE, source.fileName)] = [...found].sort((a, b) => a - b);
            }
        }
        return named;
    };
    const written = (ends: Record<string, Record<number, string>>): Record<string, number[]> =>
        Object.fromEntries(Object.entries(ends).map(([file, theirs]) => [file, Object.keys(theirs).map(Number)]));

    it('has its end written down wherever our code names one', () => {
        expect(namedInOurCode(isLong)).toEqual(written(ENDS));
    });

    const hidesBlows = (id: number): boolean => {
        const one = sequences.has(id) ? sequence(id) : undefined;
        return (
            id >= FIRST_THAT_IS_NO_DEATH &&
            !!one?.frames?.length &&
            (one.forcedPriority ?? 0) > BLOWS_COUNT_FOR &&
            cyclesOf(one) >= HIDES_A_BLOW_TICKS * CYCLES_A_TICK &&
            skeletonOf(one.frames[0].frame) !== human
        );
    };

    it("has its end written down where it is a monster's and would hide its blows", () => {
        expect(namedInOurCode(hidesBlows)).toEqual(written(ENDS_OF_MONSTERS));
    });

    it("knows the spring of the Rogues' Den for one, and a wave of the hand for none", () => {
        expect([isLong(2239), isLong(863)]).toEqual([true, false]);
    });

    it("knows a ghost's fading in and the Kalphite Queen's first death for such, and her rising for none", () => {
        expect([1438, 1190, 1181].map(hidesBlows)).toEqual([true, true, false]);
    });
});
