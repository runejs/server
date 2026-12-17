import { draftItem, itemKey, wikiId } from './draft';
import type { WikiItem } from './types';

const ironDagger: WikiItem = {
    id: 1203,
    name: 'Iron dagger',
    incomplete: false,
    members: false,
    tradeable: true,
    stackable: false,
    noted: false,
    equipable: true,
    equipable_by_player: true,
    equipable_weapon: true,
    cost: 35,
    weight: 0.453,
    quest_item: false,
    release_date: '2001-01-04',
    duplicate: false,
    examine: 'Short but pointy.',
    wiki_name: 'Iron dagger (Unpoisoned)',
    wiki_url: 'https://oldschool.runescape.wiki/w/Iron_dagger#Unpoisoned',
    equipment: {
        attack_stab: 5,
        attack_slash: 3,
        attack_crush: -4,
        attack_magic: 1,
        attack_ranged: 0,
        defence_stab: 0,
        defence_slash: 0,
        defence_crush: 0,
        defence_magic: 1,
        defence_ranged: 0,
        melee_strength: 4,
        ranged_strength: 0,
        magic_damage: 0,
        prayer: 0,
        slot: 'weapon',
        requirements: { attack: 1 },
    },
    weapon: { attack_speed: 4, weapon_type: 'stab_sword' },
};

const cached = { gameId: 1203, key: 'rs:iron_dagger', name: 'Iron dagger', value: 35 };
const block = { name: 'Iron dagger', value: 35, model: { inventory: 2350 } };

describe('itemKey', () => {
    it('is rs: and the name in snake case', () => {
        expect(itemKey('Iron dagger')).toBe('rs:iron_dagger');
        expect(itemKey("Nulodion's notes")).toBe('rs:nulodion_s_notes');
        expect(itemKey('Rune 2h sword')).toBe('rs:rune_2h_sword');
        expect(itemKey('Bronze arrow(p++)')).toBe('rs:bronze_arrow_p_plus_plus');
    });
});

describe('wikiId', () => {
    it('is the page name without the fragment', () => {
        expect(wikiId('https://oldschool.runescape.wiki/w/Iron_dagger#Unpoisoned')).toBe('Iron_dagger');
    });
});

describe('draftItem', () => {
    it('writes every bonus including zeros and the bonuses ranged and magic will read later', () => {
        const draft = draftItem({ wiki: ironDagger, cache: cached, existing: [] });
        expect(draft.key).toBe('rs:iron_dagger');
        expect(draft.config).toMatchObject({
            examine: 'Short but pointy.',
            tradable: true,
            weight: 0.453,
            equippable: true,
            metadata: { wikiId: 'Iron_dagger' },
        });
        expect(draft.config.equipment_data).toEqual({
            equipment_slot: 'main_hand',
            equipment_type: 'one_handed',
            requirements: { skills: { attack: 1 } },
            offensive_bonuses: { speed: 4, stab: 5, slash: 3, crush: -4, magic: 1, ranged: 0 },
            defensive_bonuses: { stab: 0, slash: 0, crush: 0, magic: 1, ranged: 0 },
            skill_bonuses: { strength: 4, prayer: 0, ranged_strength: 0, magic_damage: 0 },
            weapon_info: { style: 'dagger' },
        });
        expect(draft.config.groups).toEqual(['equipment', 'weapon', 'main_hand', 'iron_metal', 'dagger']);
    });

    it('copies animations from a configured weapon of the same style and says so', () => {
        const animations = { attack: { stab: 400, slash: 451 }, block: 397 };
        const draft = draftItem({
            wiki: ironDagger,
            cache: cached,
            existing: [],
            styleAnimations: style => (style === 'dagger' ? { source: 'rs:bronze_dagger', animations } : null),
        });
        expect(draft.config.equipment_data?.weapon_info?.animations).toEqual(animations);
        expect(draft.notes).toContainEqual(expect.stringContaining('rs:bronze_dagger'));
    });

    it('turns the wiki two-handed slot into main_hand with equipment_type two_handed', () => {
        const wiki: WikiItem = {
            ...ironDagger,
            id: 1319,
            name: 'Rune 2h sword',
            equipment: { ...ironDagger.equipment!, slot: '2h' },
            weapon: { attack_speed: 7, weapon_type: '2h_sword' },
        };
        const draft = draftItem({ wiki, cache: { gameId: 1319, key: 'rs:rune_2h_sword', name: 'Rune 2h sword', value: 1 }, existing: [] });
        expect(draft.config.equipment_data?.equipment_slot).toBe('main_hand');
        expect(draft.config.equipment_data?.equipment_type).toBe('two_handed');
        expect(draft.config.equipment_data?.weapon_info?.style).toBe('2h_sword');
    });

    it("tags metal only on metal equipment, not on a black d'hide body or a black robe", () => {
        const body = (name: string) =>
            draftItem({
                wiki: { ...ironDagger, name, equipment: { ...ironDagger.equipment!, slot: 'body' }, weapon: null },
                cache: cached,
                existing: [],
            }).config.groups;
        expect(body("Black d'hide body")).toEqual(['equipment', 'torso', 'body']);
        expect(body('Black robe')).toEqual(['equipment', 'torso', 'robe']);
        expect(body('Black platebody')).toEqual(['equipment', 'torso', 'black_metal', 'platebody']);
    });

    it('leaves the head and torso type to the author with a note', () => {
        const wiki: WikiItem = {
            ...ironDagger,
            name: 'Iron full helm',
            equipment: { ...ironDagger.equipment!, slot: 'head' },
            weapon: null,
        };
        const draft = draftItem({ wiki, cache: cached, existing: [] });
        expect(draft.config.equipment_data?.equipment_type).toBeUndefined();
        expect(draft.config.equipment_data?.offensive_bonuses?.speed).toBeUndefined();
        expect(draft.config.groups).toEqual(['equipment', 'head', 'iron_metal', 'helm']);
        expect(draft.notes).toContainEqual(expect.stringContaining('equipment_type'));
    });

    it('warns when no item has the id, or it is named differently', () => {
        expect(draftItem({ wiki: ironDagger, cache: null, existing: [] }).notes[0]).toMatch(/not in the 435 cache/);
        expect(draftItem({ wiki: ironDagger, cache: { ...cached, name: 'Bronze dagger' }, existing: [] }).notes[0]).toMatch(
            /Id 1203 is named "Bronze dagger"/,
        );
    });

    it('starts from the entry that has the id, keeping its key, preset and cache block', () => {
        const existing = [{ key: 'rs:dagger_iron', file: 'imported/1000-1499.json', config: { extends: 'rs:dagger_base', cache: block } }];
        const draft = draftItem({ wiki: ironDagger, cache: cached, existing });
        expect(draft.key).toBe('rs:dagger_iron');
        expect(draft.config.cache).toEqual(block);
        expect(draft.config.extends).toBe('rs:dagger_base');
        expect(draft.notes[0]).toMatch(/is rs:dagger_iron in imported\/1000-1499.json/);
    });

    it('drafts a plain item with no equipment block', () => {
        const wiki: WikiItem = {
            ...ironDagger,
            id: 1925,
            name: 'Bucket',
            equipable: false,
            equipable_by_player: false,
            equipment: null,
            weapon: null,
        };
        const draft = draftItem({ wiki, cache: { gameId: 1925, key: 'rs:bucket', name: 'Bucket', value: 2 }, existing: [] });
        expect(draft.config.equippable).toBeUndefined();
        expect(draft.config.equipment_data).toBeUndefined();
        expect(draft.config.groups).toBeUndefined();
    });
});
