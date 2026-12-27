import type { DynamicItemDeclaration } from '@engine/config/dynamic-items';
import { cutsceneProblems, isActorStep, stageLevel } from '@engine/world/actor/player/cutscene/problems';
import { type Beat, type Condition, type Effect, type QuestCutscene, type Trigger, type World, isOwnItem } from './schema';
import type { DynamicQuest } from './store';

/**
 * What the validator needs to know about the game outside the quest. The server answers from its configs; tests
 * answer from a fixture.
 */
export interface QuestCatalog {
    /** Whether a tile is open floor an NPC can stand on; not checked when absent (no world loaded). */
    standable?(at: { x: number; y: number; level: number }): boolean;
    npcExists(key: string): boolean;
    itemExists(key: string): boolean;
    /** What is wrong with one of a quest's own items. Without it, only its clone's existence is checked. */
    itemProblems?(declaration: DynamicItemDeclaration): string[];
    /** What the keeper should look at in one of a quest's own items (stats above the game's best in the slot). */
    itemWarnings?(declaration: DynamicItemDeclaration): string[];
    /** Whether this object stands on this tile with this option. Without it, planted objects are not checked. */
    objectAt?(objectId: number, at: { x: number; y: number; level: number }, option: string): boolean;
    /** Whether a boss with this id is defined. Without it, boss ids are not checked. */
    bossExists?(id: string): boolean;
    /** Whether the cache has an object (loc) with this id. Without it, cutscene objects are not checked. */
    objectExists?(objectId: number): boolean;
    /** Whether this object stands on this tile, whatever its options. Without it, a cutscene's removals are trusted. */
    objectOn?(objectId: number, at: { x: number; y: number; level: number }): boolean;
    /** Whether the cache has an animation (sequence) or a spot animation with this id. Unchecked when absent. */
    animationExists?(id: number): boolean;
    graphicExists?(id: number): boolean;
}

export interface Finding {
    severity: 'error' | 'warning';
    where: string;
    message: string;
}

/**
 * The checks the schema cannot make: every name a beat uses resolves to something in the saga or the game, every
 * link between beats lands, no two beats claim the same entry, and the quest can start. Errors stop a quest from
 * loading; warnings are for whoever writes the next beat.
 */
export const validateQuest = (quest: DynamicQuest, catalog: QuestCatalog): Finding[] => {
    const findings: Finding[] = [];
    const saga = quest.saga;
    const error = (where: string, message: string) => findings.push({ severity: 'error', where, message });
    const warning = (where: string, message: string) => findings.push({ severity: 'warning', where, message });

    const roles = new Set<string>();
    const npcs = new Set<string>();
    for (const member of saga.cast) {
        if (roles.has(member.role)) {
            error(`cast.${member.role}`, 'the role is cast twice');
        }
        if (npcs.has(member.npc)) {
            error(`cast.${member.role}`, `${member.npc} plays two roles; a click on it could not tell which`);
        }
        if (!catalog.npcExists(member.npc)) {
            error(`cast.${member.role}`, `${member.npc} is not a configured NPC`);
        }
        roles.add(member.role);
        npcs.add(member.npc);
    }

    const itemIds = new Set<string>();
    const ownKeys = new Set(
        quest
            .items()
            .filter(isOwnItem)
            .map(item => quest.ownItemKey(item.id)),
    );
    for (const item of quest.items()) {
        const where = `items.${item.id}`;
        if (itemIds.has(item.id)) {
            error(where, `${item.id} is declared twice; a saga item's id names one item`);
        }
        itemIds.add(item.id);
        if (!isOwnItem(item)) {
            if (!catalog.itemExists(item.item)) {
                error(where, `${item.item} is not a configured item`);
            } else {
                warning(where, `${item.item} is an ordinary item: any copy counts as this one. Make it the quest's own with "clone".`);
            }
            continue;
        }
        const declaration = quest.itemDeclaration(item);
        if (ownKeys.has(declaration.clone)) {
            continue;
        }
        const problems = catalog.itemProblems
            ? catalog.itemProblems(declaration)
            : catalog.itemExists(declaration.clone)
              ? []
              : [`${declaration.clone} is not an item to clone`];
        for (const problem of problems) {
            error(where, problem);
        }
        if (problems.length === 0) {
            for (const note of catalog.itemWarnings?.(declaration) ?? []) {
                warning(where, note);
            }
        }
    }

    if (saga.rewards.scrollItem && !catalog.itemExists(saga.rewards.scrollItem)) {
        error('rewards.scrollItem', `${saga.rewards.scrollItem} is not a configured item`);
    }

    const acts = saga.acts.map(act => act.n);
    saga.acts.forEach((act, index) => {
        if (act.n !== index + 1) {
            error(`acts[${index}]`, `acts are numbered from 1 without gaps; expected ${index + 1}, found ${act.n}`);
        }
    });

    const endings = new Set(saga.endings.map(ending => ending.id));
    const beatIds = new Set<string>();
    const entries = new Set<string>();

    const checkItem = (where: string, ref: string) => {
        if (ref.startsWith('rs:')) {
            if (!catalog.itemExists(ref)) {
                error(where, `${ref} is not a configured item`);
            }
        } else if (!quest.sagaItem(ref)) {
            error(where, `${ref} is not one of the saga's items`);
        }
    };

    const checkRole = (where: string, role: string) => {
        if (!roles.has(role)) {
            error(where, `${role} is not a cast role`);
        }
    };

    const checkConditions = (where: string, conditions: Condition[] | undefined) => {
        for (const condition of conditions ?? []) {
            if ('hasItem' in condition) {
                checkItem(where, condition.hasItem);
            } else if ('lacksItem' in condition) {
                checkItem(where, condition.lacksItem);
            } else if ('ending' in condition && !endings.has(condition.ending)) {
                error(where, `${condition.ending} is not one of the saga's endings`);
            }
        }
    };

    const checkTrigger = (where: string, trigger: Trigger) => {
        if ('talk' in trigger) {
            checkRole(where, trigger.talk);
        } else if ('kill' in trigger) {
            checkRole(where, trigger.kill);
        } else if ('defeat' in trigger) {
            checkRole(where, trigger.defeat);
        } else if ('object' in trigger) {
            const at = { ...trigger.at, level: trigger.at.level ?? 0 };
            if (catalog.objectAt && !catalog.objectAt(trigger.object, at, trigger.option)) {
                error(where, `no object ${trigger.object} with option ${trigger.option} at ${at.x},${at.y},${at.level}`);
            }
        } else {
            checkRole(where, trigger.on);
            checkItem(where, trigger.use);
        }
    };

    const checkEffects = (where: string, effects: Effect[] | undefined) => {
        for (const effect of effects ?? []) {
            if ('give' in effect && !quest.sagaItem(effect.give)) {
                error(where, `${effect.give} is not one of the saga's items; only those can be given`);
            } else if ('take' in effect) {
                checkItem(where, effect.take);
            } else if ('act' in effect && !acts.includes(effect.act)) {
                error(where, `act ${effect.act} does not exist`);
            } else if ('complete' in effect && !endings.has(effect.complete)) {
                error(where, `${effect.complete} is not one of the saga's endings`);
            } else if ('cutscene' in effect) {
                if (!quest.cutscenes.some(cutscene => cutscene.id === effect.cutscene)) {
                    error(where, `${effect.cutscene} is not one of the quest's cutscenes`);
                }
            } else if ('fight' in effect) {
                if (effect.as && !catalog.npcExists(effect.as)) {
                    error(where, `${effect.as} is not a configured NPC`);
                }
                if (effect.boss && catalog.bossExists && !catalog.bossExists(effect.boss)) {
                    error(where, `${effect.boss} is not a defined boss`);
                }
                if (effect.boss && effect.arena === false) {
                    error(where, 'a boss is always fought in an arena');
                }
            }
        }
    };

    if (quest.list.length > saga.budget.maxBeats) {
        error('budget', `${quest.list.length} beats, over the budget of ${saga.budget.maxBeats}`);
    }

    for (const beat of quest.list) {
        const where = `beat ${beat.id}`;
        if (beatIds.has(beat.id)) {
            error(where, 'the id is used twice');
        }
        beatIds.add(beat.id);

        if (beat.supersedes) {
            const replaced = quest.beat(beat.supersedes);
            if (!replaced) {
                error(where, `supersedes ${beat.supersedes}, which does not exist`);
            } else if (JSON.stringify(replaced.entry) !== JSON.stringify(beat.entry)) {
                error(where, `supersedes ${beat.supersedes} but enters differently: a new version must keep the entry`);
            }
            const rivals = quest.list.filter(other => other.id !== beat.id && other.supersedes === beat.supersedes);
            if (rivals.length > 0) {
                error(where, `${beat.supersedes} is already superseded by ${rivals.map(other => other.id).join(', ')}`);
            }
        }
        // A replaced beat still loads (players' histories name it) but no longer answers anything.
        const replaced = quest.superseded(beat.id);

        const entry = beat.entry;
        if ('after' in entry) {
            const parent = quest.latest(entry.after.beat);
            const option = parent?.options?.find(candidate => candidate.id === entry.after.option);
            if (!parent) {
                error(where, `follows ${entry.after.beat}, which does not exist`);
            } else if (!option) {
                error(where, `follows option ${entry.after.option}, which ${parent.id} does not have`);
            } else if (option.goto || option.end) {
                error(
                    where,
                    `follows option ${entry.after.option}, which already ${option.goto ? `leads to ${option.goto}` : 'ends the conversation'}`,
                );
            }

            const key = `after:${quest.firstVersion(entry.after.beat)}/${entry.after.option}`;
            if (!replaced && entries.has(key)) {
                error(where, `another beat already follows ${entry.after.beat}/${entry.after.option}`);
            }
            if (!replaced) {
                entries.add(key);
            }
        } else {
            checkTrigger(where, entry.on);
            checkConditions(where, entry.when);
            for (const act of entry.acts ?? []) {
                if (act !== 0 && !acts.includes(act)) {
                    error(where, `act ${act} does not exist`);
                }
            }

            const key = `on:${quest.triggerKey(entry.on)}|${[...(entry.acts ?? [])].sort().join(',')}|${conditionsKey(entry.when)}`;
            if (!replaced && entries.has(key)) {
                error(where, 'another beat already answers this trigger in the same acts under the same conditions');
            }
            if (!replaced) {
                entries.add(key);
            }
            if ('object' in entry.on && beat.lines.some(line => line.who === 'npc')) {
                error(where, 'a planted object has no cast member to speak: use text or player lines');
            }
        }

        beat.lines.forEach((line, index) => {
            if (line.item !== undefined) {
                checkItem(`${where}.lines[${index}].item`, line.item);
            }
        });
        checkEffects(where, beat.effects);
        checkOptions(beat, quest, error, warning, checkConditions);

        if ((beat.effects ?? []).some(effect => 'fight' in effect)) {
            if (beat.options?.length) {
                error(where, 'a beat that starts a fight cannot offer options: the fight ends the conversation');
            }
            const root = rootTrigger(quest, beat);
            if (root && ('kill' in root || 'defeat' in root)) {
                error(where, 'a fight needs the cast member standing there; it cannot follow a kill or a defeat');
            }
        }

        const effects = beat.effects ?? [];
        const cutsceneAt = effects.findIndex(effect => 'cutscene' in effect);
        if (cutsceneAt !== -1) {
            if (beat.options?.length) {
                error(where, 'a beat that plays a cutscene cannot offer options: the cutscene takes over the screen');
            }
            const fightAt = effects.findIndex(effect => 'fight' in effect);
            if (fightAt !== -1 && fightAt < cutsceneAt) {
                error(where, 'a cutscene after a fight would play over it; put the cutscene first');
            }
        }

        const answersKill = 'on' in entry && 'kill' in entry.on;
        if (answersKill && beat.lines.some(line => line.who === 'npc')) {
            error(where, 'answers a kill with an NPC line, but the NPC is dead: use text or player lines');
        }
    }

    validateCutscenes(quest, catalog, error, warning, checkRole, checkItem);
    checkMilestones(quest, error);
    quest.saga.acts.forEach((act, index) => {
        if (act.boss && catalog.bossExists && !catalog.bossExists(act.boss)) {
            error(`acts[${index}]`, `${act.boss} is not a configured boss`);
        }
    });

    const starts = quest.list.some(beat => (beat.effects ?? []).some(effect => 'act' in effect && effect.act === 1));
    if (!starts) {
        error('quest', 'no beat moves to act 1, so the quest can never start');
    }

    return findings;
};

function checkOptions(
    beat: Beat,
    quest: DynamicQuest,
    error: (where: string, message: string) => void,
    warning: (where: string, message: string) => void,
    checkConditions: (where: string, conditions: Condition[] | undefined) => void,
): void {
    const seen = new Set<string>();
    for (const option of beat.options ?? []) {
        const where = `beat ${beat.id} option ${option.id}`;
        if (seen.has(option.id)) {
            error(where, 'the option id is used twice in this beat');
        }
        seen.add(option.id);
        checkConditions(where, option.when);

        if (option.goto && option.end) {
            error(where, 'an option cannot both lead somewhere and end the conversation');
        }
        if (option.goto && !quest.beat(option.goto)) {
            error(where, `leads to ${option.goto}, which does not exist`);
        }
        if (!option.goto && !option.end && !quest.continuation(beat, option.id)) {
            warning(where, 'nothing follows this option yet: a frontier');
        }
    }
}

/** The trigger a beat's conversation started from: its own, or that of the beat it follows. */
const rootTrigger = (quest: DynamicQuest, beat: Beat): Trigger | null => {
    const root = rootBeat(quest, beat);
    return root && 'on' in root.entry ? root.entry.on : null;
};

/** The beat a conversation started with: the trigger beat this one follows from, through any options. */
const rootBeat = (quest: DynamicQuest, beat: Beat): Beat | null => {
    const seen = new Set<string>();
    let current: Beat | undefined = beat;
    while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if ('on' in current.entry) {
            return current;
        }
        current = quest.beat(current.entry.after.beat);
    }
    return null;
};

/** Whether a trigger beat can play in the act: it names the act, or names none. */
const playsIn = (beat: Beat, act: number): boolean => !('on' in beat.entry) || !beat.entry.acts || beat.entry.acts.includes(act);

/**
 * Boss milestones: an act with a boss ends only by beating it. Every beat that moves on from such an act, or completes
 * the quest from it, must follow the defeat of a cast member who sends the player into that boss's fight in the act.
 */
const checkMilestones = (quest: DynamicQuest, error: (where: string, message: string) => void): void => {
    const last = Math.max(...quest.saga.acts.map(act => act.n));
    for (const act of quest.saga.acts) {
        if (!act.boss) {
            continue;
        }
        const fighters = new Set<string>();
        for (const beat of quest.list) {
            const sendsIn = (beat.effects ?? []).some(effect => 'fight' in effect && effect.boss === act.boss);
            const root = sendsIn ? rootBeat(quest, beat) : null;
            if (root && 'on' in root.entry && 'talk' in root.entry.on && playsIn(root, act.n)) {
                fighters.add(root.entry.on.talk);
            }
        }
        if (fighters.size === 0) {
            error(
                `acts[${act.n - 1}]`,
                `act ${act.n} ends at ${act.boss}, but no cast member's beat in it sends the player into that fight`,
            );
        }
        for (const beat of quest.list) {
            const movesOn = (beat.effects ?? []).some(
                effect => ('act' in effect && effect.act === act.n + 1) || ('complete' in effect && act.n === last),
            );
            if (!movesOn) {
                continue;
            }
            const root = rootBeat(quest, beat);
            const defeated = root && 'on' in root.entry && 'defeat' in root.entry.on ? root.entry.on.defeat : null;
            if (!defeated || !fighters.has(defeated) || !playsIn(root!, act.n)) {
                error(
                    `beat ${beat.id}`,
                    `moves on from act ${act.n}, which ends only by beating ${act.boss}: only the defeat beat of a cast member who sent the player into that fight may`,
                );
            }
        }
    }
};

const conditionsKey = (conditions: Condition[] | undefined): string =>
    (conditions ?? [])
        .map(condition => JSON.stringify(condition))
        .sort()
        .join('&');

/** No area may cover more than this many tiles a side: a quest listens to its places, not to the whole map. */
export const AREA_MAX_SIDE = 192;

/**
 * Checks a quest's world: areas with unique ids, corners the right way round and no bigger than a few regions; homes
 * for cast members only, one each, inside one of the areas, on a tile someone can stand on.
 */
export const validateWorld = (world: World, quest: DynamicQuest, catalog: QuestCatalog): Finding[] => {
    const findings: Finding[] = [];
    const housed = new Set<string>();
    (world.homes ?? []).forEach((home, index) => {
        const where = `world.homes[${index}] ${home.role}`;
        if (!quest.cast(home.role)) {
            findings.push({ severity: 'error', where, message: `${home.role} is not a cast role; only the cast can be moved` });
        }
        if (housed.has(home.role)) {
            findings.push({ severity: 'error', where, message: 'this cast member already has a home' });
        }
        housed.add(home.role);
        const { x, y, level } = home.at;
        const inside = world.areas.some(
            area =>
                x >= area.from.x && x <= area.to.x && y >= area.from.y && y <= area.to.y && (!area.levels || area.levels.includes(level)),
        );
        if (!inside) {
            findings.push({ severity: 'error', where, message: "a home must be inside one of the quest's areas" });
        }
        if (catalog.standable && !catalog.standable(home.at)) {
            findings.push({ severity: 'error', where, message: `nobody can stand at ${x},${y},${level}` });
        }
    });
    const ids = new Set<string>();
    world.areas.forEach((area, index) => {
        const where = `world.areas[${index}] ${area.id}`;
        if (ids.has(area.id)) {
            findings.push({ severity: 'error', where, message: 'another area already has this id' });
        }
        ids.add(area.id);
        if (area.from.x > area.to.x || area.from.y > area.to.y) {
            findings.push({ severity: 'error', where, message: '"from" is the south-west corner and "to" the north-east one' });
        }
        const side = Math.max(area.to.x - area.from.x, area.to.y - area.from.y) + 1;
        if (side > AREA_MAX_SIDE) {
            findings.push({ severity: 'error', where, message: `${side} tiles across; an area is at most ${AREA_MAX_SIDE}` });
        }
    });
    return findings;
};

/**
 * The quest's cutscenes: their actors are cast members or configured NPCs, everything they name exists in the game
 * (NPCs, items, objects, animations, spot animations), the tiles they stand on are floor, and the timeline holds
 * together (`cutsceneProblems`: actors on stage when used, ticks in order, walks within their budgets, the stage's
 * bounds). A cutscene no beat plays is a warning.
 */
const validateCutscenes = (
    quest: DynamicQuest,
    catalog: QuestCatalog,
    error: (where: string, message: string) => void,
    warning: (where: string, message: string) => void,
    checkRole: (where: string, role: string) => void,
    checkItem: (where: string, ref: string) => void,
): void => {
    const seen = new Set<string>();
    const played = new Set(
        quest.list.flatMap(beat => (beat.effects ?? []).flatMap(effect => ('cutscene' in effect ? [effect.cutscene] : []))),
    );

    for (const written of quest.cutscenes) {
        const base = `cutscenes.${written.id}`;
        if (seen.has(written.id)) {
            error(base, `two cutscenes are called ${written.id}`);
            continue;
        }
        seen.add(written.id);
        if (!played.has(written.id)) {
            warning(base, 'no beat plays this cutscene');
        }

        for (const [name, actor] of Object.entries(written.actors ?? {})) {
            if (actor.cast !== undefined) {
                checkRole(`${base}.actors.${name}`, actor.cast);
            } else if (actor.npc !== undefined && !catalog.npcExists(actor.npc)) {
                error(`${base}.actors.${name}`, `${actor.npc} is not a configured NPC`);
            }
        }

        const resolved = quest.cutscene(written.id);
        if (!resolved) {
            continue;
        }
        for (const problem of cutsceneProblems(resolved)) {
            const split = problem.indexOf(': ');
            error(`${base}.${problem.slice(0, split)}`, problem.slice(split + 2));
        }
        checkCutsceneIds(written, base, catalog, error, checkItem);
    }
};

const checkCutsceneIds = (
    cutscene: QuestCutscene,
    base: string,
    catalog: QuestCatalog,
    error: (where: string, message: string) => void,
    checkItem: (where: string, ref: string) => void,
): void => {
    // The floor the runner puts a tile without a level on. A shared stage that names none is a problem already
    // reported, and its tiles' floors are unknown, so they are not checked here
    const level = stageLevel(cutscene);
    const floor = (where: string, tile: { x: number; y: number; level?: number } | undefined) => {
        const onFloor = tile?.level ?? level;
        if (tile && onFloor !== null && catalog.standable && !catalog.standable({ x: tile.x, y: tile.y, level: onFloor })) {
            error(where, `${tile.x},${tile.y} is not open floor`);
        }
    };
    const animation = (where: string, id: number | null | undefined) => {
        if (id !== null && id !== undefined && catalog.animationExists && !catalog.animationExists(id)) {
            error(where, `animation ${id} is not in the cache`);
        }
    };
    const graphic = (where: string, id: number | undefined) => {
        if (id !== undefined && catalog.graphicExists && !catalog.graphicExists(id)) {
            error(where, `spot animation ${id} is not in the cache`);
        }
    };

    floor(`${base}.player.at`, cutscene.player?.at);
    for (const [name, actor] of Object.entries(cutscene.actors ?? {})) {
        floor(`${base}.actors.${name}.at`, actor.at);
    }
    if (typeof cutscene.end === 'object') {
        floor(`${base}.end.at`, cutscene.end.at);
    }

    // Objects the cutscene puts down itself may be taken away or animated without standing on the map
    const added = new Set<string>();
    const key = (id: number, at: { x: number; y: number }) => `${id}@${at.x},${at.y}`;
    cutscene.steps.forEach((step, index) => {
        const where = `${base}.steps.${index}`;
        if (isActorStep(step)) {
            const path = step.walk ?? step.run;
            floor(`${where}.${step.walk ? 'walk' : 'run'}`, path?.[path.length - 1]);
            floor(`${where}.teleport`, step.teleport);
            floor(`${where}.exactMove`, step.exactMove?.to);
            animation(`${where}.anim`, typeof step.anim === 'object' ? step.anim?.id : step.anim);
            graphic(`${where}.gfx`, step.gfx?.id);
            if (step.transform && !catalog.npcExists(step.transform)) {
                error(`${where}.transform`, `${step.transform} is not a configured NPC`);
            }
            return;
        }
        if ('dialogue' in step) {
            step.dialogue.forEach((line, lineIndex) => {
                if (line.npc !== undefined && !catalog.npcExists(line.npc)) {
                    error(`${where}.dialogue.${lineIndex}.npc`, `${line.npc} is not a configured NPC`);
                }
            });
            return;
        }
        if ('object' in step) {
            const change = step.object;
            if ('add' in change) {
                if (catalog.objectExists && !catalog.objectExists(change.add.id)) {
                    error(`${where}.object`, `object ${change.add.id} is not in the cache`);
                }
                added.add(key(change.add.id, change.add.at));
                return;
            }
            const target = 'remove' in change ? change.remove : change.animate;
            if ('animate' in change) {
                animation(`${where}.object.animate`, change.animate.anim);
            }
            const onFloor = target.at.level ?? level;
            const at = { x: target.at.x, y: target.at.y, level: onFloor ?? 0 };
            if (onFloor !== null && !added.has(key(target.id, at)) && catalog.objectOn && !catalog.objectOn(target.id, at)) {
                error(`${where}.object`, `no object ${target.id} at ${at.x},${at.y},${at.level}`);
            }
            if ('remove' in change) {
                added.delete(key(target.id, at));
            }
        } else if ('groundItem' in step) {
            checkItem(`${where}.groundItem`, 'add' in step.groundItem ? step.groundItem.add.item : step.groundItem.remove.item);
        } else if ('spotAnim' in step) {
            graphic(`${where}.spotAnim`, step.spotAnim.id);
        } else if ('projectile' in step) {
            graphic(`${where}.projectile`, step.projectile.gfx);
        }
    });
};
