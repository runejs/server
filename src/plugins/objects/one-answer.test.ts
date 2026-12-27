import { readFileSync, readdirSync } from 'fs';
import { join, relative } from 'path';
import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';

/**
 * One option on one object is answered by one plugin. Hooks run alongside each other, so two that name the same option both
 * answer the click: the tomato crates by the pillories opened one shop, and a tick later another. A quest's hook, one that may pass,
 * one that is asked first and one for certain tiles are meant to stand beside another.
 */
const PLUGINS = join(__dirname, '..');
/** Beside another on purpose: the Slayer Tower's statues open their wings as the double doors' plugin swings the leaves. */
const BESIDE = ['objects/doors/slayer-tower-doors.plugin.ts'];
/** They read the running world as they are imported. */
const NOT_READ = ['quests/dynamic/dynamic-quests.plugin.ts', 'world/kalphite-lair/tunnels.plugin.ts'];

describe('an object’s option', () => {
    const unread: string[] = [];
    const answers = new Map<string, Set<string>>();
    for (const file of readdirSync(PLUGINS, { recursive: true, encoding: 'utf-8' }).filter(name => name.endsWith('.plugin.ts'))) {
        let hooks: ObjectInteractionActionHook[] = [];
        try {
            hooks = require(join(PLUGINS, file)).default?.hooks ?? [];
        } catch {
            unread.push(file);
        }
        for (const hook of hooks) {
            if (
                hook.type !== 'object_interaction' ||
                hook.questRequirement ||
                hook.mayPass ||
                hook.first ||
                hook.at ||
                !hook.objectIds ||
                !hook.options
            ) {
                continue;
            }
            for (const object of [hook.objectIds].flat()) {
                for (const option of [hook.options].flat()) {
                    const key = `${object} ${option.toLowerCase()}`;
                    answers.set(key, (answers.get(key) ?? new Set()).add(relative(PLUGINS, join(PLUGINS, file))));
                }
            }
        }
    }

    it('is found in the plugins at all', () => {
        expect(answers.size).toBeGreaterThan(500);
        expect(unread.filter(file => readFileSync(join(PLUGINS, file), 'utf-8').includes("'object_interaction'"))).toEqual(NOT_READ);
    });

    it('is answered by one plugin', () => {
        const several = [...answers]
            .map(([key, files]) => [key, [...files].filter(file => !BESIDE.includes(file))] as const)
            .filter(([, files]) => files.length > 1)
            .map(([key, files]) => `${key}: ${files.join(', ')}`);
        expect(several).toEqual([]);
    });
});
