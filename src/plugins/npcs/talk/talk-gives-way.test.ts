import { readFileSync, readdirSync } from 'fs';
import { join, relative, sep } from 'path';
import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';

/**
 * Every NPC's ordinary talk is heard after any quest that speaks through them. A talk hook that does not declare `mayPass`
 * answers alongside the quest's, and the player gets two conversations at once; one with a priority as high answers in its place.
 */
const PLUGINS = join(__dirname, '..', '..');
/** Below a classic quest's lines for one who has not begun it (-10, `classicTalkHooks`) and a dynamic quest's (0). */
const BEHIND_QUESTS = -20;
/** Tutorial Island's banker has words of his own for those in the tutorial, and passes everyone else to the bank's. */
const PASSES_TO_THE_BANK = 'rs:banker:953';
/** The hooks that answer every option of theirs, whose NPCs are never talked to: fishing spots. */
const NEVER_TALKED_TO = ['rs:fishing'];
/** The hooks that are no talk of an NPC's own: an arena's keeper hands something back, and one whose food is brought takes it. */
const NOT_TALK = ['rs:arenas', 'rs:gnome_deliveries'];

const isOrdinary = (file: string): boolean => relative(PLUGINS, file).split(sep)[0] !== 'quests';
const talks = ({ options }: NpcInteractionActionHook): boolean =>
    options === undefined || [options].flat().some(option => option.toLowerCase() === 'talk-to');

describe('ordinary talk', () => {
    const files = readdirSync(PLUGINS, { recursive: true, encoding: 'utf-8' })
        .filter(file => file.endsWith('.plugin.ts'))
        .map(file => join(PLUGINS, file))
        .filter(isOrdinary);
    const unread: string[] = [];

    const hooks = files.flatMap(file => {
        let plugin: { pluginId?: string; hooks?: NpcInteractionActionHook[] } = {};
        try {
            plugin = require(file).default ?? {};
        } catch {
            // It reads the running world as it is imported
            unread.push(file);
        }
        return (plugin.hooks ?? [])
            .filter(
                hook =>
                    hook.type === 'npc_interaction' &&
                    talks(hook) &&
                    // Asked ahead of the quests on purpose, and no talk of the NPC's own: a clue scroll's bearer, whom it passes on without one
                    !hook.first &&
                    ![...NEVER_TALKED_TO, ...NOT_TALK].includes(plugin.pluginId ?? ''),
            )
            .map(hook => ({ who: `${relative(PLUGINS, file)}: ${[hook.npcs ?? 'everyone'].flat().join(', ')}`, hook }));
    });

    it('is in none of the plugins that cannot be read here', () => {
        expect(unread.filter(file => readFileSync(file, 'utf-8').includes('npc_interaction'))).toEqual([]);
    });

    it('is found at all', () => {
        expect(hooks.length).toBeGreaterThan(200);
    });

    it('gives way to any quest that speaks through the NPC', () => {
        const inTheWay = hooks.filter(({ hook }) => !hook.mayPass || (hook.priority ?? 0) > BEHIND_QUESTS);
        expect(inTheWay.map(({ who }) => who)).toEqual([]);
    });

    it('answers Talk-to, and not whatever else is clicked', () => {
        expect(hooks.filter(({ hook }) => hook.options === undefined).map(({ who }) => who)).toEqual([]);
    });

    it('is walked to, not called across the room', () => {
        expect(hooks.filter(({ hook }) => !hook.walkTo).map(({ who }) => who)).toEqual([]);
    });

    it('is one talk to a person: of two, only the first is ever heard', () => {
        const talkers = new Map<string, Set<string>>();
        for (const { who, hook } of hooks) {
            for (const npc of [hook.npcs ?? []].flat()) {
                talkers.set(npc, (talkers.get(npc) ?? new Set()).add(who.split(':')[0]));
            }
        }
        const twice = [...talkers].filter(([npc, files]) => files.size > 1 && npc !== PASSES_TO_THE_BANK);
        expect(twice.map(([npc, files]) => `${npc}: ${[...files].join(', ')}`)).toEqual([]);
    });
});
