import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { type NpcPresetConfiguration, type NpcServerConfig, loadNpcConfigurations, resolveNpcExtends } from './npc-config';

jest.mock('@server/game/game-server', () => ({
    filestore: { configStore: { npcStore: { getNpc: () => ({}) } } },
}));

const presets: NpcPresetConfiguration = {
    'rs:knight_base': {
        game_id: -1,
        killable: true,
        combat: { type: 'melee', attack_type: 'slash', sounds: { attack: 2500, death: 512 } },
        animations: { attack: 390, defend: 388, death: 836 },
        drop_table: [
            { itemKey: 'rs:bones', frequency: 'always', amount: 1 },
            { itemKey: 'rs:coins', frequency: '1/4', amount: 5 },
        ],
        metadata: {},
    },
    'rs:black_knight_base': {
        extends: 'rs:knight_base',
        game_id: -1,
        skills: { hitpoints: 42, attack: 25 },
        metadata: {},
    } as NpcServerConfig,
};

describe('resolveNpcExtends', () => {
    it('lets an NPC override one field of its preset and keeps the rest', () => {
        const resolved = resolveNpcExtends(
            { extends: 'rs:knight_base', game_id: 19, animations: { attack: 406 }, combat: { sounds: { attack: 2502 } }, metadata: {} },
            presets,
        );
        expect(resolved.animations).toEqual({ attack: 406, defend: 388, death: 836 });
        expect(resolved.combat).toEqual({ type: 'melee', attack_type: 'slash', sounds: { attack: 2502, death: 512 } });
        expect(resolved.killable).toBe(true);
        expect(resolved.game_id).toBe(19);
    });

    it('resolves a preset that extends another preset', () => {
        const resolved = resolveNpcExtends({ extends: 'rs:black_knight_base', game_id: 178, metadata: {} }, presets);
        expect(resolved.skills).toEqual({ hitpoints: 42, attack: 25 });
        expect(resolved.combat?.attack_type).toBe('slash');
        expect(resolved.extends).toBeUndefined();
    });

    it("replaces the preset's lists rather than merging them by index", () => {
        const resolved = resolveNpcExtends(
            { extends: 'rs:knight_base', game_id: 1, drop_table: [{ itemKey: 'rs:ashes', frequency: 'always', amount: 1 }], metadata: {} },
            presets,
        );
        expect(resolved.drop_table).toEqual([{ itemKey: 'rs:ashes', frequency: 'always', amount: 1 }]);
    });

    it('survives a preset that extends itself', () => {
        const looping: NpcPresetConfiguration = { 'rs:loop': { extends: 'rs:loop', game_id: -1, killable: true, metadata: {} } };
        expect(resolveNpcExtends({ extends: 'rs:loop', game_id: 2, metadata: {} }, looping).killable).toBe(true);
    });
});

describe('loadNpcConfigurations', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'npc-config-'));
        // The preset lives in another file than the NPC that extends it
        writeFileSync(
            join(dir, 'a.json'),
            JSON.stringify({ 'rs:aggressive_knight': { extends: 'rs:knight_base', game_id: 179, combat: { aggressive: true } } }),
        );
        writeFileSync(join(dir, 'b.json'), JSON.stringify({ presets }));
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    it("translates the NPC with its preset's words and its own on top", async () => {
        const { npcs } = await loadNpcConfigurations(dir);
        const knight = npcs['rs:aggressive_knight'];
        expect(knight.killable).toBe(true);
        expect(knight.combat?.aggressive).toBe(true);
        expect(knight.combat?.attackType).toBe('slash');
        expect(knight.combatAnimations?.attack).toBe(390);
    });

    it('reads a list of attacks, each filled from the combat block where it says nothing', async () => {
        writeFileSync(
            join(dir, 'c.json'),
            JSON.stringify({
                'rs:battle_mage': {
                    game_id: 900,
                    combat: {
                        type: 'magic',
                        spell: 'rs:fire_strike',
                        attack_range: 8,
                        attacks: [{ type: 'melee', attack_type: 'stab', weight: 3, animation: 412 }, { type: 'magic' }],
                    },
                },
                'rs:archer': { game_id: 901, combat: { type: 'ranged', attack_range: 7, ammunition: 'rs:bronze_arrow' } },
            }),
        );
        const { npcs } = await loadNpcConfigurations(dir);
        expect(npcs['rs:battle_mage'].combat?.attacks).toEqual([
            { type: 'melee', attackType: 'stab', attackRange: 1, spell: 'rs:fire_strike', animation: 412, weight: 3 },
            { type: 'magic', attackType: 'magic', attackRange: 8, spell: 'rs:fire_strike', weight: 1 },
        ]);
        expect(npcs['rs:archer'].combat?.attacks).toEqual([
            { type: 'ranged', attackType: 'ranged', attackRange: 7, ammunition: 'rs:bronze_arrow', weight: 1 },
        ]);
    });
});
