// First, as the families and the config read each other
import '@engine/config/config-handler';
import { readFileSync } from 'node:fs';
import type { CombatHit, CombatHitAction, CombatHitActionHook } from '@engine/action/pipe/combat-hit.action';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import * as data from '../../../data/config/block-sounds.json';
import { blockSoundsOn } from './block-sounds';
import plugin from './hit-sounds.plugin';

const LAST_OF_THE_435 = 3238;
const names: Record<string, number> = JSON.parse(readFileSync('data/config/registry/sound-names.json', 'utf8')).names;
const soundsOf: Record<string, (string | number)[]> = data.sounds;
const item = (key?: string) => (key ? { key: `rs:${key}` } : undefined);
const kindOn = (shield?: string, body?: string): string | undefined => {
    const heard = blockSoundsOn(item(shield), item(body));
    return Object.keys(soundsOf).find(kind => soundsOf[kind] === heard);
};

describe('what a blow that takes nothing is heard on', () => {
    // OSRS's recordings by shield and body (wt/music-tools/ear/blockall.py), and a film of 25 February 2013
    it.each([
        ['wood_armour3', 'wooden_shield', undefined],
        ['brassclash', 'training_shield', undefined],
        ['brassclash2', 'iron_kiteshield', 'moonclan_armour'],
        ['dragon_shield', 'anti_dragon_shield', 'black_platebody_g'],
        ['blade5', 'black_kiteshield_g', 'black_platebody_g'],
        ['swordclash6', 'mirror_shield', undefined],
        ['granite_shield', 'toktz_ket_xil', 'dharoks_body_75'],
        ['crystal_armour', 'crystal_shield_4_10', undefined],
        ['steel2', undefined, 'adamant_platebody'],
        ['steel', undefined, 'black_platebody_g'],
        ['leather_hit', undefined, 'studded_body'],
        ['leather_hit', undefined, 'veracs_top_50'],
        ['brassclash', undefined, 'dharoks_body_75'],
        ['karil_spikebody', undefined, 'karils_top_100'],
        ['human_block', undefined, 'mystic_robe_top'],
        ['human_block', undefined, undefined],
    ])('is %s on %s and %s', (kind, shield, body) => {
        expect(kindOn(shield, body)).toBe(kind);
    });

    // Lost City 289's items (defend_sound), where no recording says otherwise
    it.each([
        ['swordclash6', 'rune_kiteshield', undefined],
        ['swordclash6', 'saradomin_kiteshield', undefined],
        ['swordclash2', 'mithril_sq_shield', undefined],
        ['blade4', 'steel_kiteshield:8746', undefined],
        ['swordclash3', undefined, 'rune_platebody_g'],
        ['blade2_mail', undefined, 'steel_chainbody'],
        ['wood_armour3', undefined, 'splitbark_body'],
    ])('is taken to be %s on %s and %s', (kind, shield, body) => {
        expect(kindOn(shield, body)).toBe(kind);
    });

    it('is the body where the hand holds a defender or a book', () => {
        expect(kindOn('rune_defender', 'karils_top_100')).toBe('karil_spikebody');
        expect(kindOn('holy_book')).toBe('human_block');
    });

    it('is not known of every shield and body, and is nothing then', () => {
        expect([blockSoundsOn(item('white_kiteshield'), item('studded_body')), blockSoundsOn(undefined, item('white_platebody'))]).toEqual([
            [],
            [],
        ]);
    });

    it("is one of the 435's own sounds, five to a kind but for the unarmoured", () => {
        const all = Object.values(soundsOf).flat();
        const ids = all.map(sound => (typeof sound === 'number' ? sound : names[sound.replace('rs:sound/', '')]));
        expect(all.filter((_, i) => ids[i] === undefined || ids[i] > LAST_OF_THE_435)).toEqual([]);
        expect(new Set(ids).size).toBe(ids.length);
        expect(Object.keys(soundsOf).filter(kind => soundsOf[kind].length !== 5)).toEqual(['human_block']);
        const used = [...data.shields, ...data.bodies].map(({ sound }) => sound).filter(sound => sound !== 'body');
        expect([...new Set(used)].sort()).toEqual(Object.keys(soundsOf));
    });

    it('has no row for something that is not worn there', async () => {
        const registry = new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
        const items: ItemDetails[] = Object.values((await loadItemConfigurations('data/config/items', registry)).items);
        for (const [slot, rows] of [
            ['off_hand', data.shields],
            ['torso', data.bodies],
        ] as const) {
            const keys = items.filter(({ equipmentData }) => equipmentData?.equipmentSlot === slot).map(({ key }) => key);
            expect(rows.filter(row => !keys.some(key => new RegExp(`^rs:(${row.items})$`).test(key))).map(row => row.items)).toEqual([]);
        }
    }, 60_000);
});

describe('a blow at a player', () => {
    const { handler } = plugin.hooks![0] as CombatHitActionHook;
    const HUMAN_BLOCK = 'rs:sound/human_block_1';
    const heardOf = (hit: Partial<CombatHit>, source: unknown = { type: 'npc' }): unknown[] => {
        const target = { type: 'player', appearance: { gender: 0 }, getEquippedItem: () => null, playSound: jest.fn() };
        void handler!({ hit: { damage: 0, kind: 'miss', ...hit }, source, target } as unknown as CombatHitAction);
        return target.playSound.mock.calls;
    };

    it('is heard on them twenty cycles on when it takes nothing, however it came', () => {
        for (const combatType of ['melee', 'ranged', 'magic'] as const) {
            expect(heardOf({ combatType })).toEqual([[HUMAN_BLOCK, 1, 20]]);
        }
    });

    it('is a cry when it hurts, and no block with it', () => {
        expect(heardOf({ damage: 3, kind: 'hit' })).toEqual([[expect.stringMatching(/human_hit[234]$/), 1, 20]]);
    });

    it("is not heard of a splash, a ring of recoil's nothing, or a hazard's", () => {
        expect([heardOf({ unseen: true }), heardOf({ recoil: true }), heardOf({}, null)]).toEqual([[], [], []]);
    });
});
