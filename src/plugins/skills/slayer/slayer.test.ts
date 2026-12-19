import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import * as data from '../../../../data/config/slayer.json';
import {
    type Assignment,
    eligibleAssignments,
    masterByNpc,
    masterRefusal,
    pickAssignment,
    slayerLevelOf,
    slayerMaster,
    slayerMasterIds,
    slayerTask,
    slayerTaskOf,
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
    });

    it('counts a monster for its task by key, and gives the Slayer level its monsters ask for', () => {
        expect(slayerTaskOf('rs:goblin')).toBe('goblins');
        expect(slayerTaskOf('rs:cave_crawler')).toBe('cave_crawlers');
        expect(slayerLevelOf('rs:cave_crawler')).toBe(10);
        expect(slayerLevelOf('rs:goblin')).toBeUndefined();
        expect(slayerTaskOf('rs:lumbridge_castle_cook')).toBeUndefined();
    });

    it("refuses a player below a master's combat or Slayer level", () => {
        expect(masterRefusal(slayerMaster('vannaka')!, 39, 1)).toBe('You need a combat level of at least 40 to receive tasks from me.');
        expect(masterRefusal(slayerMaster('vannaka')!, 40, 1)).toBeNull();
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
