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
            step.dialogue.forEach((line, lineIndex) => {
                if (line.actor !== undefined && (!known(line.actor) || line.actor === PLAYER)) {
                    problem(`${where}.dialogue.${lineIndex}`, `${line.actor} is not an actor on stage`);
                }
            });
        }
        if ('object' in step) {
            const change = step.object;
            onStage(`${where}.object`, 'add' in change ? change.add.at : 'remove' in change ? change.remove.at : change.animate.at);
        }
        if ('projectile' in step) {
            for (const end of [step.projectile.from, step.projectile.to]) {
                if (typeof end === 'string') {
                    if (!known(end)) {
                        problem(`${where}.projectile`, `${end} is not an actor on stage`);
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
        if (!known(ref)) {
            problem(where, `${ref} is not an actor on stage`);
            return;
        }
        const declared = ref === PLAYER ? undefined : actors[ref];
        if (declared?.enters !== undefined && step.at < declared.enters) {
            problem(where, `${ref} enters on tick ${declared.enters}, after this step`);
        }
        if (gone.has(ref)) {
            problem(where, `${ref} has already left the stage`);
        }
        if (ref === PLAYER && (step.transform !== undefined || step.despawn !== undefined)) {
            problem(where, 'the player cannot be transformed or taken off the stage');
        }
        if (step.exactMove) {
            if (ref !== PLAYER) {
                problem(`${where}.exactMove`, 'only the player can be moved exactly; an NPC walks, runs or teleports');
            }
            onStage(`${where}.exactMove`, step.exactMove.to);
            position.set(ref, step.exactMove.to);
        }
        if (typeof step.face === 'string' && !known(step.face)) {
            problem(`${where}.face`, `${step.face} is not an actor on stage`);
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
                if (step.at + (step.ticks ?? needs) > length) {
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
