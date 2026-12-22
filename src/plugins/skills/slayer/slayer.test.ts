import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import * as data from '../../../../data/config/slayer-tasks.json';
import {
    type Assignment,
    eligibleAssignments,
    masterByNpc,
    masterRefusal,
    pickAssignment,
    slayerMaster,
    slayerMasterIds,
    slayerTask,
    slayerTaskOf,
    taskSlayerLevel,
    turaelSwaps,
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

describe('slayer', () => {
    it('has the five masters of 2006, from Turael to Duradel, by their NPCs', () => {
        expect(slayerMasterIds()).toEqual(['turael', 'mazchna', 'vannaka', 'chaeldar', 'duradel']);
        expect(masterByNpc('rs:vannaka')).toBe('vannaka');
        expect(slayerMaster('duradel')).toMatchObject({ combatLevel: 100, slayerLevel: 50 });
        // All of Duradel's tasks are 150 to 199 (the old RuneScape wiki, Nov 2006)
        expect(new Set(slayerMaster('duradel')!.assigns.map(each => each.amount.join('-')))).toEqual(new Set(['150-199']));
    });

    it('counts a monster for its task by key', () => {
        expect(slayerTaskOf('rs:goblin')).toBe('goblins');
        expect(slayerTaskOf('rs:cave_crawler')).toBe('cave_crawlers');
        expect(slayerTaskOf('rs:lumbridge_castle_cook')).toBeUndefined();
        // The werewolves are Canifis's citizens and their wolf forms (LC 377's slayer_werewolf), not the trapdoor's guard
        expect(slayerTaskOf('rs:wolfman')).toBe('werewolves');
        expect(slayerTaskOf('rs:wolfwoman:1035')).toBe('werewolves');
        expect(slayerTaskOf('rs:man:1024')).toBe('werewolves');
        expect(slayerTaskOf('rs:werewolf')).toBeUndefined();
        // A task's Slayer level is the highest its monsters ask, in rune-js-combat's levels
        expect(taskSlayerLevel(slayerTask('cave_crawlers')!)).toBe(10);
        expect(taskSlayerLevel(slayerTask('goblins')!)).toBe(1);
    });

    it("refuses a player below a master's combat or Slayer level", () => {
        // In 2006 only Chaeldar and Duradel ask a level
        expect(masterRefusal(slayerMaster('vannaka')!, 3, 1)).toBeNull();
        expect(masterRefusal(slayerMaster('chaeldar')!, 69, 1)).toBe('You need a combat level of at least 70 to receive tasks from me.');
        expect(masterRefusal(slayerMaster('chaeldar')!, 70, 1)).toBeNull();
        expect(masterRefusal(slayerMaster('duradel')!, 100, 49)).toMatch(/Slayer level of at least 50/);
        expect(masterRefusal(slayerMaster('turael')!, 3, 1)).toBeNull();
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
        const noQuest = eligibleAssignments(turael, { combatLevel: 30, slayerLevel: 30, questDone: quest => !quest }).map(
            each => each.task,
        );
        expect(noQuest).not.toContain('banshees');
    });

    it("swaps only another master's task Turael never sets himself, once", () => {
        expect(turaelSwaps({ task: 'aberrant_spectres', remaining: 90, master: 'vannaka' })).toBe(true);
        expect(turaelSwaps({ task: 'aberrant_spectres', remaining: 90, master: 'vannaka', swapped: true })).toBe(false);
        expect(turaelSwaps({ task: 'goblins', remaining: 20, master: 'mazchna' })).toBe(false);
        expect(turaelSwaps({ task: 'banshees', remaining: 20, master: 'turael' })).toBe(false);
    });

    it('has a tip for most tasks, from 2009scape', () => {
        expect(slayerTask('banshees')?.tip?.join(' ')).toMatch(/earmuffs/);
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
