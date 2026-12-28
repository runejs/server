import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import * as data from '../../../../data/config/slayer-tasks.json';
import * as unreached from '../../../tools/ways/known-unreached.json';
import {
    type Assignment,
    bestMaster,
    countsFor,
    eligibleAssignments,
    masterByNpc,
    masterTakes,
    pickAssignment,
    slayerMaster,
    slayerMasterIds,
    slayerTask,
    taskSlayerLevel,
    taskTitle,
    turaelReplaces,
} from './slayer';

const npcKeys = (): Set<string> => {
    const keys = new Set<string>();
    const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
            const path = join(dir, name);
            if (statSync(path).isDirectory()) {
                walk(path);
            } else if (name.endsWith('.json')) {
                Object.keys(JSON.parse(readFileSync(path, 'utf8'))).forEach(key => keys.add(key));
            }
        }
    };
    walk('data/config/npcs');
    return keys;
};

/** The NPCs the world's spawns place, off the disk: the config's own list is empty in a unit test. */
/** Whole squares the walk of ways:check gets nowhere in, for those who stand there and do nothing, whom it does not list: Lletya and Arandar. */
const SHUT = ['36_49', '37_52'];

/** Every kind of NPC that stands somewhere players get to: what ways:check has as out of reach (known-unreached.json) does not count. */
const withinReach = (): Set<string> => {
    const { default: _, ...reasons } = unreached as unknown as Record<string, Record<string, string[]>>;
    const out = new Set<string>();
    for (const squares of Object.values(reasons)) {
        for (const [heading, keys] of Object.entries(squares)) {
            keys.forEach(key => out.add(`${key} ${heading.split(' ')[0]}`));
        }
    }
    const keys = new Set<string>();
    for (const file of readdirSync('data/config/npc-spawns', { recursive: true, encoding: 'utf8' }).filter(name =>
        name.endsWith('.json'),
    )) {
        const spawns: { npc: string; spawn_x: number; spawn_y: number }[] = JSON.parse(
            readFileSync(join('data/config/npc-spawns', file), 'utf8'),
        );
        for (const { npc, spawn_x, spawn_y } of spawns) {
            const square = `${spawn_x >> 6}_${spawn_y >> 6}`;
            if (!SHUT.includes(square) && !out.has(`${npc} ${square}`)) {
                keys.add(npc);
            }
        }
    }
    return keys;
};

describe('slayer', () => {
    it('has the five masters of 2006, from Turael to Duradel, by their NPCs', () => {
        expect(slayerMasterIds()).toEqual(['turael', 'mazchna', 'vannaka', 'chaeldar', 'duradel']);
        expect(masterByNpc('rs:vannaka')).toBe('vannaka');
        expect(slayerMaster('duradel')).toMatchObject({ combatLevel: 100, slayerLevel: 50 });
        // All of Duradel's tasks are 150 to 199 (the old RuneScape wiki, Nov 2006)
        expect(new Set(slayerMaster('duradel')!.assigns.map(each => each.amount.join('-')))).toEqual(new Set(['150-199']));
    });

    it('counts a monster for its task by key', () => {
        expect(countsFor('goblins', 'rs:goblin')).toBe(true);
        expect(countsFor('cave_crawlers', 'rs:cave_crawler')).toBe(true);
        expect(countsFor('goblins', 'rs:lumbridge_castle_cook')).toBe(false);
        // The werewolves are Canifis's citizens and their wolf forms (LC 377's slayer_werewolf), not the trapdoor's guard
        expect(countsFor('werewolves', 'rs:wolfman')).toBe(true);
        expect(countsFor('werewolves', 'rs:wolfwoman:1035')).toBe(true);
        expect(countsFor('werewolves', 'rs:man:1024')).toBe(true);
        expect(countsFor('werewolves', 'rs:werewolf')).toBe(false);
        // A task's Slayer level is the highest its monsters ask, in rune-js-combat's levels
        expect(taskSlayerLevel(slayerTask('cave_crawlers')!)).toBe(10);
        expect(taskSlayerLevel(slayerTask('goblins')!)).toBe(1);
    });

    it("counts a family's young and its kings, blue baby dragons but no others, and a death wing twice", () => {
        // Jagex's launch news names the baby blue dragon; 52, 4665 and 4666 are the blue ones by their colours in the cache
        const baby = (id: number) => countsFor('blue_dragons', `rs:baby_dragon:${id}`);
        expect([52, 4665, 4666].map(baby)).toEqual([true, true, true]);
        expect([1589, 4667, 4668].map(baby)).toEqual([false, false, false]);
        expect(countsFor('black_dragons', 'rs:king_black_dragon')).toBe(true);
        expect(countsFor('dagannoth', 'rs:dagannoth_rex')).toBe(true);
        expect(countsFor('bats', 'rs:death_wing') && countsFor('ghosts', 'rs:death_wing')).toBe(true);
    });

    it("takes on a player at a master's combat and Slayer level, and names the highest who would", () => {
        const takes = (id: string, combat: number, slayer = 1) => masterTakes(slayerMaster(id)!, combat, slayer);
        expect([takes('turael', 3), takes('mazchna', 19), takes('mazchna', 20)]).toEqual([true, false, true]);
        expect([takes('vannaka', 39), takes('vannaka', 40)]).toEqual([false, true]);
        expect([takes('chaeldar', 69), takes('chaeldar', 70)]).toEqual([false, true]);
        expect([takes('duradel', 99, 50), takes('duradel', 100, 49), takes('duradel', 100, 50)]).toEqual([false, false, true]);
        expect([3, 20, 40, 70, 100].map(combat => bestMaster(combat, 1))).toEqual(['turael', 'mazchna', 'vannaka', 'chaeldar', 'chaeldar']);
        expect(bestMaster(100, 50)).toBe('duradel');
    });

    it('gives no task whose monsters nobody can get to: those of quests the world lacks', () => {
        // Brought out by a script: fished up, or out of a fungus, a shadow or a hole in the wall, which do stand somewhere
        const broughtOut: Record<string, string[]> = {
            mogres: [],
            mutated_zygomites: ['rs:fungi'],
            shades: ['rs:loar_shadow'],
            wall_beasts: ['rs:hole_in_the_wall'],
        };
        const standing = withinReach();
        const absent = Object.entries(data.tasks).filter(([id, { npcs }]) => !(id in broughtOut) && !npcs.some(npc => standing.has(npc)));
        const marked = Object.entries(data.tasks).filter(([, task]) => 'nowhere' in task && task.nowhere);
        // A monster put in the world, or a way built to it, takes the mark off its task
        expect(marked.map(([id]) => id)).toEqual(absent.map(([id]) => id));
        expect(marked).toHaveLength(9);
        expect(
            Object.values(broughtOut)
                .flat()
                .filter(npc => !standing.has(npc)),
        ).toEqual([]);

        const everything = { combatLevel: 126, slayerLevel: 99, questDone: () => true };
        const given = slayerMasterIds().flatMap(id => eligibleAssignments(slayerMaster(id)!, everything).map(each => each.task));
        expect(given.filter(task => marked.some(([id]) => id === task))).toEqual([]);
        expect(given).toContain('mogres');
    });

    it('always has a task for whoever a master takes on', () => {
        for (const id of slayerMasterIds()) {
            const master = slayerMaster(id)!;
            const weakest = {
                combatLevel: master.combatLevel ?? 3,
                slayerLevel: master.slayerLevel ?? 1,
                questDone: (quest?: string) => !quest,
            };
            expect(eligibleAssignments(master, weakest)).not.toEqual([]);
        }
    });

    it("gives the tasks of late 2006, and none that came to a master's list later", () => {
        const given = (id: string) => slayerMaster(id)!.assigns.map(each => each.task);
        expect(given('turael')).not.toContain('icefiends');
        // As Jagex's own page has him (knowledge base article 2382, 12 July 2006)
        expect(given('mazchna')).toHaveLength(30);
        expect(given('mazchna')).toEqual(expect.arrayContaining(['icefiends', 'moss_giants']));
        expect(given('mazchna').filter(task => ['hill_giants', 'cockatrice'].includes(task))).toEqual([]);
        expect(given('vannaka').filter(task => ['abyssal_demons', 'gargoyles', 'nechryael'].includes(task))).toEqual([]);
        expect(given('chaeldar')).toEqual(expect.arrayContaining(['cave_bugs', 'crawling_hands']));
        expect(given('duradel').filter(task => ['trolls', 'skeletal_wyverns'].includes(task))).toEqual([]);
        // tip.it's 32 of October 2006, and the nechryael Jagex gave back to him on the 18th
        expect(given('duradel')).toHaveLength(33);
        expect(given('duradel')).toEqual(expect.arrayContaining(['turoth', 'jellies', 'nechryael', 'mogres']));
        for (const id of slayerMasterIds()) {
            expect(new Set(given(id)).size).toBe(given(id).length);
        }
    });

    it('assigns only what the player meets the Slayer and combat needs of', () => {
        const turael = slayerMaster('turael')!;
        const weakling = eligibleAssignments(turael, { combatLevel: 3, slayerLevel: 1, questDone: () => true }).map(each => each.task);
        expect(weakling).toEqual(expect.arrayContaining(['goblins', 'birds', 'rats', 'spiders']));
        // Cows want combat 5, as OSRS has it
        expect(weakling).not.toContain('cows');
        expect(weakling).not.toContain('cave_crawlers');
        expect(weakling).not.toContain('wolves');
        const strong = eligibleAssignments(turael, { combatLevel: 30, slayerLevel: 10, questDone: () => true }).map(each => each.task);
        expect(strong).toEqual(expect.arrayContaining(['cave_crawlers', 'wolves']));
        const noQuest = eligibleAssignments(turael, {
            combatLevel: 30,
            slayerLevel: 30,
            questDone: quest => !quest,
        }).map(each => each.task);
        expect(noQuest).not.toContain('banshees');
    });

    it.each([
        ['rs:dragon_slayer', ['black_dragons', 'blue_dragons', 'bronze_dragons', 'green_dragons', 'iron_dragons', 'steel_dragons']],
        ['rs:ernest_the_chicken', ['killerwatts']],
        ['rs:lost_city', ['mutated_zygomites', 'otherworldly_beings']],
    ])('keeps for those who have done %s: %s', (behind, tasks) => {
        const given = (questDone: (quest?: string) => boolean) =>
            slayerMasterIds().flatMap(id =>
                eligibleAssignments(slayerMaster(id)!, { combatLevel: 126, slayerLevel: 99, questDone }).map(({ task }) => task),
            );
        const without = given(quest => quest !== behind);
        const kept = given(() => true).filter(task => !without.includes(task));
        expect([...new Set(kept)].sort()).toEqual(tasks);
    });

    it('has Turael replace only a task he never sets himself', () => {
        expect(['aberrant_spectres', 'goblins', 'banshees'].map(turaelReplaces)).toEqual([true, false, false]);
    });

    it('has a tip for every task, and names it in capitals when it is set', () => {
        expect(Object.entries(data.tasks).filter(([, task]) => !task.tip)).toEqual([]);
        // The sword and the battle-axe came to this tip in May 2018
        expect(slayerTask('turoth')!.tip).toMatch(/a Leaf-Tipped Spear, Broad Arrows, or a Magic Dart to harm them\.$/);
        expect(taskTitle(slayerTask('cave_slime')!)).toBe('Cave Slimes');
    });

    it('picks by weight, and an amount in the range', () => {
        const choices: Assignment[] = [
            { task: 'goblins', amount: [15, 50], weight: 7 },
            { task: 'cows', amount: [15, 50], weight: 8 },
        ];
        expect(pickAssignment(choices, (low, high) => (high === 15 ? 7 : low))).toEqual({ task: 'goblins', amount: 15 });
        expect(pickAssignment(choices, (low, high) => (high === 15 ? 8 : high))).toEqual({ task: 'cows', amount: 50 });
        expect(pickAssignment([], () => 1)).toBeNull();
    });

    it('names only NPCs the game has, and tasks every master gives exist', () => {
        const keys = npcKeys();
        const named = Object.values(data.tasks).flatMap(task => task.npcs);
        expect(named.filter(key => !keys.has(key))).toEqual([]);
        for (const id of slayerMasterIds()) {
            const master = slayerMaster(id)!;
            expect(keys.has(master.npc)).toBe(true);
            expect(master.assigns.filter(each => !slayerTask(each.task) || each.weight <= 0)).toEqual([]);
        }
    });
});
