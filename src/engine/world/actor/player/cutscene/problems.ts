import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { type ActorStep, type Cutscene, PLAYER, type Step, type Tile } from './schema';

/** How far a camera target may be from the middle of the stage: well inside the 104 tiles the client loads. */
export const CAMERA_REACH = 32;

const CHUNK = 8;

/**
 * The tiles a private stage covers: whole chunks around its middle, as an arena opens them.
 */
export const stageBounds = (cutscene: Cutscene): Area | null => {
    if (cutscene.stage === 'shared') {
        return null;
    }
    const { around, radiusChunks = 1 } = cutscene.stage;
    const chunkX = around.x >> 3;
    const chunkY = around.y >> 3;
    return {
        x: (chunkX - radiusChunks) * CHUNK,
        y: (chunkY - radiusChunks) * CHUNK,
        w: (radiusChunks * 2 + 1) * CHUNK,
        h: (radiusChunks * 2 + 1) * CHUNK,
        level: around.level ?? 0,
    };
};

/**
 * The floor a tile without a `level` is on: a private stage's `around` floor (0 when it has none), and on a shared
 * stage the floor of `player.at`, which a shared stage must name (see `cutsceneProblems`). Null for a shared stage
 * that does not, which only a cutscene with problems has.
 */
export const stageLevel = (cutscene: Pick<Cutscene, 'stage' | 'player'>): number | null =>
    cutscene.stage === 'shared' ? (cutscene.player?.at?.level ?? null) : (cutscene.stage.around.level ?? 0);

/** The tick the cutscene ends on. */
export const cutsceneLength = (cutscene: Cutscene): number => cutscene.length ?? Math.max(...cutscene.steps.map(step => step.at)) + 1;

export const isActorStep = (step: Step): step is ActorStep => 'actor' in step;

const chebyshev = (from: Tile, to: Tile): number => Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y));

/**
 * What is wrong with a cutscene that its schema cannot see: references to actors who are not on stage, ticks out
 * of order, walks that cannot finish in their budget, tiles off the stage. Nothing here needs the game's config;
 * checking ids against it is the quest validator's job. Each problem is `"<where>: <what>"`.
 */
export const cutsceneProblems = (cutscene: Cutscene): string[] => {
    const problems: string[] = [];
    const problem = (where: string, what: string) => problems.push(`${where}: ${what}`);
    const actors = cutscene.actors ?? {};
    const bounds = stageBounds(cutscene);
    const middle: Tile = cutscene.stage === 'shared' ? (cutscene.player?.at ?? { x: 0, y: 0 }) : cutscene.stage.around;
    const length = cutsceneLength(cutscene);

    if (PLAYER in actors) {
        problem('actors.player', '"player" is the player watching; name the actor something else');
    }
    if (cutscene.stage === 'shared' && cutscene.player?.at === undefined) {
        // Without a starting tile the camera's reach has nothing to be measured from
        problem('player.at', 'a shared-stage cutscene says where the player stands');
    } else if (cutscene.stage === 'shared' && cutscene.player?.at?.level === undefined) {
        // The floor its tiles are on: without it the game and its checks could put them on different floors
        problem('player.at.level', 'a shared-stage cutscene names the floor it plays on: give player.at a level');
    }
    for (const [name, actor] of Object.entries(actors)) {
        if (actor.enters !== undefined && actor.enters >= length) {
            problem(`actors.${name}.enters`, `${name} would enter on tick ${actor.enters}, but the cutscene ends on tick ${length}`);
        }
    }

    const onStage = (where: string, tile: Tile) => {
        if (bounds && !areaContains(bounds, new Position(tile.x, tile.y, tile.level ?? bounds.level))) {
            problem(
                where,
                `${tile.x},${tile.y} is off the stage (${bounds.x},${bounds.y} to ${bounds.x + bounds.w - 1},${bounds.y + bounds.h - 1})`,
            );
        }
    };
    if (cutscene.player?.at) {
        onStage('player.at', cutscene.player.at);
    }
    for (const [name, actor] of Object.entries(actors)) {
        onStage(`actors.${name}.at`, actor.at);
    }

    // Where each actor is as the steps play, to measure walks against their budgets
    const position = new Map<string, Tile>(Object.entries(actors).map(([name, actor]) => [name, actor.at]));
    if (cutscene.player?.at) {
        position.set(PLAYER, cutscene.player.at);
    }
    const gone = new Set<string>();
    const known = (ref: string) => ref === PLAYER || ref in actors;
    /** Why an actor is not on stage at a tick of the steps played so far, or null when it is. */
    const absent = (ref: string, tick: number): string | null => {
        if (!known(ref)) {
            return `${ref} is not an actor on stage`;
        }
        const enters = ref === PLAYER ? undefined : actors[ref].enters;
        if (enters !== undefined && tick < enters) {
            return `${ref} enters on tick ${enters}, after this step`;
        }
        if (gone.has(ref)) {
            return `${ref} has already left the stage`;
        }
        return null;
    };

    let lastTick = 0;
    cutscene.steps.forEach((step, index) => {
        const where = `steps.${index}`;
        if (step.at < lastTick) {
            problem(where, `tick ${step.at} comes after tick ${lastTick}; list the steps in the order they play`);
        }
        lastTick = Math.max(lastTick, step.at);
        if (step.at >= length) {
            problem(where, `tick ${step.at} is past the cutscene's length of ${length}`);
        }

        if (isActorStep(step)) {
            checkActorStep(step, where);
            return;
        }
        if ('camera' in step && step.camera !== 'reset') {
            for (const target of [step.camera.moveTo, step.camera.lookAt]) {
                if (target && chebyshev(target, middle) > CAMERA_REACH) {
                    problem(`${where}.camera`, `${target.x},${target.y} is more than ${CAMERA_REACH} tiles from the stage's middle`);
                }
            }
        }
        if ('dialogue' in step) {
            if (cutscene.caption !== undefined) {
                problem(`${where}.dialogue`, "the chatbox shows the cutscene's caption all through, and a dialogue would take its place");
            }
            step.dialogue.forEach((line, lineIndex) => {
                if (line.continue === false && lineIndex !== step.dialogue.length - 1) {
                    problem(
                        `${where}.dialogue.${lineIndex}`,
                        'a line without continue is the last of its step: the cutscene goes on past it',
                    );
                }
                if (line.actor === undefined) {
                    return;
                }
                const why = line.actor === PLAYER ? `${line.actor} is not an actor on stage` : absent(line.actor, step.at);
                if (why) {
                    problem(`${where}.dialogue.${lineIndex}`, why);
                }
            });
        }
        if ('sound' in step && step.sound.from) {
            onStage(`${where}.sound`, step.sound.from);
        }
        if ('object' in step) {
            const change = step.object;
            onStage(`${where}.object`, 'add' in change ? change.add.at : 'remove' in change ? change.remove.at : change.animate.at);
        }
        if ('projectile' in step) {
            for (const end of [step.projectile.from, step.projectile.to]) {
                if (typeof end === 'string') {
                    const why = absent(end, step.at);
                    if (why) {
                        problem(`${where}.projectile`, why);
                    }
                } else {
                    onStage(`${where}.projectile`, end);
                }
            }
        }
        if ('groundItem' in step) {
            onStage(`${where}.groundItem`, 'add' in step.groundItem ? step.groundItem.add.at : step.groundItem.remove.at);
        }
        if ('spotAnim' in step) {
            onStage(`${where}.spotAnim`, step.spotAnim.at);
        }
    });

    function checkActorStep(step: ActorStep, where: string): void {
        const ref = step.actor;
        const why = absent(ref, step.at);
        if (why) {
            problem(where, why);
            if (!known(ref)) {
                return;
            }
        }
        if (ref === PLAYER && step.despawn !== undefined) {
            problem(where, 'the player cannot be taken off the stage');
        }
        if (step.hidden !== undefined && ref !== PLAYER) {
            problem(`${where}.hidden`, 'only the player can be hidden; an NPC enters late or despawns');
        }
        if (step.exactMove) {
            if (ref !== PLAYER) {
                problem(`${where}.exactMove`, 'only the player can be moved exactly; an NPC walks, runs or teleports');
            }
            onStage(`${where}.exactMove`, step.exactMove.to);
            position.set(ref, step.exactMove.to);
        }
        if (typeof step.face === 'string') {
            const target = absent(step.face, step.at);
            if (target) {
                problem(`${where}.face`, target);
            }
        }
        if (step.teleport) {
            onStage(`${where}.teleport`, step.teleport);
            position.set(ref, step.teleport);
        }
        const path = step.walk ?? step.run;
        if (path) {
            path.forEach((tile, tileIndex) => onStage(`${where}.${step.walk ? 'walk' : 'run'}.${tileIndex}`, tile));
            const from = position.get(ref);
            if (from) {
                let tiles = 0;
                let at = from;
                for (const tile of path) {
                    tiles += chebyshev(at, tile);
                    at = tile;
                }
                const perTick = step.run ? 2 : 1;
                const needs = Math.ceil(tiles / perTick);
                if (step.ticks !== undefined && step.ticks < needs) {
                    problem(`${where}.ticks`, `${tiles} tiles take ${needs} ticks ${step.run ? 'running' : 'walking'}, not ${step.ticks}`);
                }
                if (!step.cutShort && step.at + (step.ticks ?? needs) > length) {
                    problem(where, `the ${step.run ? 'run' : 'walk'} is still going when the cutscene ends on tick ${length}`);
                }
            }
            position.set(ref, path[path.length - 1]);
        }
        if (step.despawn) {
            gone.add(ref);
        }
    }

    return problems;
};
