import { readFileSync } from 'fs';
import { join } from 'path';
import { type Changing, type Findings, type KnownVarbits, type QuestValues, faults, trimmed, written } from './register';

const list = (sections: Partial<KnownVarbits> = {}): KnownVarbits => ({
    set: {},
    byDeed: {},
    wrong: {},
    quests: {},
    others: {},
    unseen: {},
    ...sections,
});
const thing = (variable: number | string, varp: number, ...things: string[]): Changing => ({ variable, varp, things });
const quest = (name: string, sends: [number | string, number[]][] = [], tabName?: string): QuestValues => ({
    name,
    tabName,
    sends: new Map(sends.map(([variable, values]) => [variable, new Set(values)])),
});
const found = (findings: Partial<Findings>): string[] =>
    faults({ known: list(), changing: [], quests: [], setsSome: () => true, ...findings });

describe('the variables objects and NPCs change by', () => {
    const drain = thing(2568, 222, 'object 2843', 'object 17431');

    it('are wrong where nothing sets them and no reason is given', () => {
        expect(found({ changing: [drain] })).toEqual(['nothing sets varbit 2568 (object 2843, object 17431)']);
        expect(found({ changing: [drain], known: list({ others: { Farming: [2568] } }) })).toEqual([]);
        expect(found({ changing: [drain], known: list({ wrong: { 'The key never shows': [2568] } }) })).toEqual([]);
    });

    it('are set by a plugin’s own code, or with the whole varp', () => {
        expect(found({ changing: [drain], known: list({ set: { 'a.ts': [2568] } }) })).toEqual([]);
        expect(found({ changing: [drain], known: list({ set: { 'a.ts': ['varp 222'] } }) })).toEqual([]);
        expect(found({ changing: [drain], known: list({ set: { 'a.ts': [2568] } }), setsSome: () => false })).toEqual([
            'a.ts sets no variable any more, and is listed as setting varbit 2568',
        ]);
    });

    it('have to be set once their quest is here, by either of its names', () => {
        const known = list({ quests: { 'Digsite Quest': [2547] } });
        const changing = [thing(2547, 135, 'object 2359')];
        const unset = ['The Dig Site is here, and nothing sets its varbit 2547 (object 2359)'];
        expect(found({ known, changing, quests: [quest('The Golem')] })).toEqual([]);
        expect(found({ known, changing, quests: [quest('The Dig Site')] })).toEqual(unset);
        expect(
            found({
                known: list({ quests: { "Mourning's Ends Part 1": [2547] } }),
                changing,
                quests: [quest("Mourning's Ends Part I", [], "Mourning's Ends Part 1")],
            }),
        ).toHaveLength(1);
        expect(found({ known, changing, quests: [quest('The Dig Site', [[2547, [0, 1]]])] })).toEqual([]);
    });

    it('have to change at some stage of the quest that sends them, or by what the player does', () => {
        const quests = [
            quest('Demon Slayer', [
                [2568, [0]],
                [2379, [0]],
            ]),
        ];
        // 2379 changes nothing in the cache
        expect(found({ changing: [drain], quests })).toEqual(['Demon Slayer sends varbit 2568 as 0 at every stage']);
        expect(found({ changing: [drain], quests, known: list({ byDeed: { 'Demon Slayer': [2568] } }) })).toEqual([]);
    });

    it('show each look at some stage of their quest, and stand somewhere', () => {
        const chicken = { thing: 'NPC 3290', byValue: [288, 288, 288], stands: true };
        const ernest = { thing: 'NPC 3289', byValue: [-1, -1, -1, 287], stands: true };
        const changing = [{ ...thing('varp 32', 32, 'NPC 3290', 'NPC 3289'), looks: [chicken, ernest] }];
        const quests = [quest('Ernest the Chicken', [['varp 32', [0, 1, 2]]])];
        const unseen = ['Ernest the Chicken never shows NPC 3289 as 287 (varp 32 at 3)'];
        expect(found({ changing, quests })).toEqual(unseen);
        expect(found({ changing, quests, known: list({ byDeed: { 'Ernest the Chicken': ['varp 32'] } }) })).toEqual([]);
        expect(found({ changing, quests, known: list({ unseen: { 'A film has none': ['NPC 3289 as 287'] } }) })).toEqual([]);
        expect(found({ changing, quests: [quest('Ernest the Chicken', [['varp 32', [0, 3]]])] })).toEqual([]);
        // Another's quest: not here, so nothing of it is asked
        expect(found({ changing, known: list({ quests: { 'Ernest the Chicken': ['varp 32'] } }) })).toEqual([]);
    });

    it('stand nowhere only with a reason, which goes once it is not needed', () => {
        const changing = [
            { ...thing('varp 32', 32, 'NPC 3289'), looks: [{ thing: 'NPC 3289', byValue: [-1, -1, -1, 287], stands: false }] },
        ];
        const quests = [quest('Ernest the Chicken', [['varp 32', [0, 3]]])];
        const known = list({ unseen: { 'Ernest is spawned for his player': ['NPC 3289'] } });
        expect(found({ changing, quests })).toEqual(['Ernest the Chicken changes NPC 3289, which stands nowhere']);
        expect(found({ changing, quests, known })).toEqual([]);
        expect(found({ known })).toEqual(['NPC 3289 is listed as never seen, and nothing here says so any more']);
    });

    it('are all in the cache, if the list has them', () => {
        expect(found({ known: list({ others: { Farming: ['varp 502'] } }) })).toEqual([
            'nothing in the cache changes by varp 502, listed under "Farming"',
        ]);
    });

    it('leave the list as they are set', () => {
        const known = list({ quests: { 'The Golem': [355, 356], 'Sea Slug Quest': ['varp 159'] } });
        const changing = [thing(355, 437, 'object 6293'), thing(356, 437, 'object 6303'), thing('varp 159', 159, 'NPC 697')];
        const quests = [quest('The Golem', [[355, [0, 1]]]), quest('Sea Slug', [['varp 159', [0, 12]]])];
        expect(trimmed({ known, changing, quests }).quests).toEqual({ 'The Golem': [356] });
    });
});

it('the list is written as the tool writes it, and gives each variable one place', () => {
    const file = readFileSync(join('src', 'tools', 'varbits', 'known-varbits.json'), 'utf8');
    const known: KnownVarbits = JSON.parse(file);
    expect(written(known)).toBe(file);
    const reasons = [known.set, known.wrong, known.quests, known.others].flatMap(section => Object.values(section).flat());
    expect(new Set(reasons).size).toBe(reasons.length);
});
