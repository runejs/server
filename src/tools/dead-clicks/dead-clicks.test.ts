import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { unhandledActions } from '@engine/action/unhandled';
import * as configHandler from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import type { NpcDetails } from '@engine/config/npc-config';
import { actionHookMap } from '@engine/plugins/loader';
import { Position } from '@engine/world/position';
import type { LandscapeObject, ObjectConfig } from '@runejs/filestore';
import { groundItemAnswer, keepOutOfTheCatalogue, npcAnswer, objectAnswer, pinnedObjectIds } from './answers';
import { extended, notKnown, trimmed, written } from './known';
import { Places } from './places';
import { type DeadClick, groupClicks, groupLaterForms, workOf } from './register';
import { Scripts377 } from './scripts-377';
import { landings, tilesNamedIn } from './walk';

const withFiles = (files: Record<string, string>, use: (dir: string) => void): void => {
    const dir = mkdtempSync(join(tmpdir(), 'dead-clicks-'));
    try {
        for (const [name, text] of Object.entries(files)) {
            mkdirSync(join(dir, name, '..'), { recursive: true });
            writeFileSync(join(dir, name), text);
        }
        use(dir);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
};

describe('the list of known dead clicks', () => {
    const door = { kind: 'objects' as const, id: 11707, name: 'Door', option: 'open' };
    const man = { kind: 'npcs' as const, id: 'rs:man:0', name: 'Man', option: 'talk-to' };

    const nothing = { objects: {}, npcs: {}, items: {} };

    it('names one it does not have, by id and option whatever it is called', () => {
        const known = extended(nothing, [door, man]);
        expect(known).toEqual({ objects: { 'Door: open': [11707] }, npcs: { 'Man: talk-to': ['rs:man:0'] }, items: {} });
        expect(notKnown([{ ...door, name: 'House door' }, man], known)).toEqual([]);
        expect(
            notKnown(
                [
                    { ...door, option: 'close' },
                    { ...door, id: 11708 },
                ],
                known,
            ),
        ).toEqual(['objects 11707 (Door): close', 'objects 11708 (Door): open']);
    });

    it('only gets shorter when trimmed, and stays as it was, to the letter, with nothing to take out', () => {
        const known = extended(nothing, [{ ...door, id: 2 }, door, { ...door, id: 2, name: 'Gate', option: 'close' }, man]);
        expect(trimmed(known, kind => kind === 'npcs')).toEqual({ ...nothing, npcs: { 'Man: talk-to': ['rs:man:0'] } });
        expect(trimmed(known, (_kind, id) => id !== 11707).objects).toEqual({ 'Door: open': [2], 'Gate: close': [2] });
        expect(written(trimmed(known, () => true))).toBe(written(known));
        expect(JSON.parse(written(known))).toEqual(known);
    });
});

describe('whether a click is answered', () => {
    const DOOR = { objectId: 1530, x: 3200, y: 3200, level: 0, type: 0, orientation: 0 } as LandscapeObject;
    const CONFIG = { name: 'Door', options: ['Open'], rendering: { sizeX: 1, sizeY: 1 } } as unknown as ObjectConfig;
    const HERE = new Position(3200, 3200, 0);
    const handler = jest.fn();

    beforeAll(keepOutOfTheCatalogue);
    afterEach(() => {
        for (const type of Object.keys(actionHookMap)) {
            delete actionHookMap[type];
        }
    });

    const withHooks = (hooks: ActionHook[]): void => {
        for (const hook of hooks) {
            (actionHookMap[hook.type] ??= []).push(hook);
        }
    };

    it('is what the engine matches: by id and option, walking or not, and no handler runs', () => {
        withHooks([
            { type: 'object_interaction', objectIds: 1530, options: ['open'], walkTo: true, handler } as ActionHook,
            { type: 'object_interaction', objectIds: 1530, options: 'knock', walkTo: false, handler } as ActionHook,
        ]);
        expect(objectAnswer(DOOR, CONFIG, HERE, 'open')).toBe('always');
        expect(objectAnswer(DOOR, CONFIG, HERE, 'knock')).toBe('always');
        expect(objectAnswer(DOOR, CONFIG, HERE, 'close')).toBe('never');
        expect(objectAnswer({ ...DOOR, objectId: 1531 }, CONFIG, HERE, 'open')).toBe('never');
        expect(handler).not.toHaveBeenCalled();
        expect(unhandledActions.ranked()).toEqual([]);
    });

    it('is only so on its tile for a hook pinned there, and only in its quest for one gated on a stage', () => {
        withHooks([
            {
                type: 'object_interaction',
                objectIds: 1530,
                options: 'open',
                at: { x: 3200, y: 3200, level: 0 },
                walkTo: true,
                handler,
            } as ActionHook,
            {
                type: 'object_interaction',
                objectIds: 24,
                options: 'open',
                questRequirement: { questId: 'rs:q', stages: [5, 'complete'] },
                walkTo: true,
                handler,
            } as ActionHook,
        ]);
        expect(objectAnswer(DOOR, CONFIG, HERE, 'open')).toBe('always');
        expect(objectAnswer(DOOR, CONFIG, new Position(3201, 3200, 0), 'open')).toBe('never');
        expect([...pinnedObjectIds()]).toEqual([1530]);
        expect(objectAnswer({ ...DOOR, objectId: 24 }, CONFIG, HERE, 'open')).toBe('quest');
    });

    it('is not, past the first option, by a hook that names none and never looks at which was clicked', () => {
        const deaf = { type: 'object_interaction', objectIds: 'rs:object/1530', walkTo: true, handler: () => undefined } as ActionHook;
        withHooks([deaf]);
        expect(objectAnswer(DOOR, CONFIG, HERE, 'craft-rune')).toBe('always');
        expect(objectAnswer(DOOR, CONFIG, HERE, 'pray', false)).toBe('never');
        withHooks([{ ...deaf, handler: ({ option }: { option: string }) => option } as ActionHook]);
        expect(objectAnswer(DOOR, CONFIG, HERE, 'pray', false)).toBe('always');
        // And the hooks are all there again
        expect(objectAnswer(DOOR, CONFIG, HERE, 'craft-rune')).toBe('always');
    });

    it("is asked of the NPC one shows as, by that one's key", () => {
        withHooks([{ type: 'npc_interaction', npcs: 'rs:reldo', options: 'talk-to', walkTo: true, handler } as ActionHook]);
        const multi = { key: 'rs:unnamed_647', name: null } as unknown as NpcDetails;
        const reldo = { key: 'rs:reldo', name: 'Reldo' } as unknown as NpcDetails;
        // No config is loaded here: the pipe looks the NPC itself up, for the one it is a variation of
        const lookup = jest.spyOn(configHandler, 'findNpc').mockReturnValue(multi);
        expect(npcAnswer(multi, reldo, HERE, 'talk-to')).toBe('always');
        expect(npcAnswer(multi, null, HERE, 'talk-to')).toBe('never');
        lookup.mockRestore();
    });

    it('is asked of an item on the ground by its own words there, and not of the same word in the pack', () => {
        withHooks([
            { type: 'spawned_item_interaction', itemIds: 1511, options: 'light', walkTo: true, handler } as ActionHook,
            { type: 'item_interaction', itemIds: 1511, options: 'reset', handler } as ActionHook,
        ]);
        const lookup = jest
            .spyOn(configHandler, 'findItem')
            .mockReturnValue({ groundOptions: [null, null, 'Take', 'Light', 'Reset'] } as unknown as ItemDetails);
        expect(groundItemAnswer(1511, 4)).toEqual({ option: 'light (on the ground)', answer: 'always' });
        expect(groundItemAnswer(1511, 5)).toEqual({ option: 'reset (on the ground)', answer: 'never' });
        expect(groundItemAnswer(1511, 1)).toBeUndefined();
        lookup.mockRestore();
    });
});

describe('where a click is', () => {
    it('is F2P by the zone list, and in a town by the map labels, a cellar under its place', () => {
        const maps = {
            'free2play.csv': '// surface map\n0_50_50_0_0\n0_50_50_8_0\n',
            'labels.txt': '=Lumbridge,3239,3233,1\n=Draynor/Village,3120,3267,1\n=Wizards/Tower,3300,3200,0\n',
        };
        withFiles(maps, dir => {
            const places = new Places(dir);
            expect(places.tierOf({ x: 3207, y: 3207, level: 1 })).toBe('F2P town');
            expect(places.tierOf({ x: 3207, y: 3208, level: 0 })).toBe("members' town");
            expect(places.tierOf({ x: 3207, y: 9607, level: 0 })).toBe('members');
            expect([
                places.nameOf({ x: 3130, y: 3260, level: 0 }),
                places.nameOf({ x: 3300, y: 9601, level: 0 }),
                places.nameOf({ x: 100, y: 100, level: 0 }),
            ]).toEqual(['Draynor Village', 'under Wizards Tower', 'square 1_1']);
        });
    });

    it('is reached from the tiles content writes, however it writes them', () => {
        const text = `new Position(3222, 3218), new Position(3104, 9576, 0); at: [3108, 3362, 1], to: { x: 3109, y: 3366, level: 2 } "x": 2515, "y": 3164`;
        expect(tilesNamedIn(text)).toEqual([
            { x: 3222, y: 3218, level: 0 },
            { x: 3104, y: 9576, level: 0 },
            { x: 3108, y: 3362, level: 1 },
            { x: 3109, y: 3366, level: 2 },
            { x: 2515, y: 3164, level: 0 },
        ]);
    });
});

describe('the landings', () => {
    it("are the plugins' and the data's, not number pairs in NPC and item files, nor a test's", () => {
        const files = {
            'plugins/ship.ts': 'new Position(2834, 3335)',
            'plugins/ship.test.ts': 'new Position(2000, 3000)',
            'config/barrows.json': '{ "x": 3565, "y": 3288 }',
            'config/npcs/imported/0-499.json': '{ "colours": [[2578, 3010]] }',
        };
        withFiles(files, dir => {
            expect(landings(join(dir, 'plugins'), join(dir, 'config'))).toEqual([
                { x: 2834, y: 3335, level: 0 },
                { x: 3565, y: 3288, level: 0 },
            ]);
        });
    });
});

describe("a source's scripts", () => {
    it('are found by the type or its category, and are unknown for an id it has not', () => {
        const source = {
            'pack/loc.pack': '1530=poordoor\n1531=rock\n1532=vase\n',
            'pack/npc.pack': '',
            'pack/obj.pack': '1917=beer\n',
            'scripts/doors.loc': '[poordoor]\ncategory=door_closed\n[rock]\nname=Rock\n',
            'scripts/doors.rs2': '[oploc1,_door_closed]\n@open;\n[oploc2,rock]\n[opheld1,beer]\n',
        };
        withFiles(source, dir => {
            const scripts = new Scripts377(dir);
            expect([
                scripts.has('loc', 1530, 1),
                scripts.has('loc', 1530, 2),
                scripts.has('loc', 1531, 2),
                scripts.has('loc', 9999, 1),
            ]).toEqual(['yes', 'no', 'yes', '-']);
            expect(scripts.has('obj', 1917, 1)).toBe('yes');
        });
    });
});

describe('the groups', () => {
    const click = (over: Partial<DeadClick>): DeadClick => ({
        kind: 'object',
        id: 1,
        base: 1,
        name: 'Crate',
        option: 'search',
        answer: 'never',
        later: false,
        at: { x: 3200, y: 3200, level: 0 },
        tier: 'F2P',
        place: 'Lumbridge',
        reached: true,
        scripted: 'no',
        ...over,
    });
    const tile = (x: number) => ({ at: { x, y: 3200, level: 0 } });

    it('come by name and option, F2P towns first however many stand elsewhere, unreached ones last', () => {
        const groups = groupClicks([
            ...[1, 2, 3].map(x => click({ name: 'Wall', option: 'lean', tier: 'members', ...tile(x) })),
            click({ name: 'Vault', option: 'open', reached: false, tier: 'F2P town' }),
            click({ name: 'Bank booth', option: 'use', tier: 'F2P town' }),
            click({ id: 2, base: 2, scripted: 'yes', ...tile(9) }),
            click({}),
        ]);
        expect(groups.map(({ name, placed, unreached }) => [name, placed, unreached])).toEqual([
            ['Bank booth', 1, 0],
            ['Crate', 2, 0],
            ['Wall', 3, 0],
            ['Vault', 1, 1],
        ]);
        expect(groups[1]).toMatchObject({ ids: [1, 2], scripted: 'yes', work: 'search' });
    });

    it('count an NPC two spawn lists place once, and one object once whatever its later forms', () => {
        const man = { kind: 'npc' as const, key: 'rs:man', name: 'Man', option: 'talk-to' };
        const [men] = groupClicks([
            click({ ...man, ...tile(1), lists: ['main', 'branch'] }),
            click({ ...man, ...tile(2), lists: ['main'] }),
            click({ ...man, ...tile(3), lists: ['branch'] }),
            click({ ...man, ...tile(4), lists: ['branch'] }),
        ]);
        expect([men.byTier.F2P, men.lists, men.work]).toEqual([3, { main: 2, branch: 3 }, 'talk']);
        const [trees, ...others] = groupLaterForms([
            click({ name: 'Yew tree', option: 'guide', later: true }),
            click({ name: 'Magic Tree', option: 'guide', later: true }),
        ]);
        expect([trees.name, trees.placed, others]).toEqual(['Yew tree, Magic Tree', 1, []]);
    });

    it('say what work an option is', () => {
        expect(['climb-up', 'use-quickly', 'chop down', 'inspect', 'read', 'dance'].map(workOf)).toEqual([
            'ways',
            'services',
            'skills',
            'farming',
            'search',
            'other',
        ]);
    });
});
