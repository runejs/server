import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ModError } from '@engine/mods/manifest';
import { kindRefResolver } from './cache-refs';
import { KindRegistry } from './kind-registries';
import {
    type NpcCombatServerConfig,
    type NpcPresetConfiguration,
    type NpcServerConfig,
    loadNpcConfigurations,
    npcSoundProblems,
    resolveNpcExtends,
} from './npc-config';
import { NATIVE_NPC_COUNT, NpcRegistry } from './npc-registry';

const presets: NpcPresetConfiguration = {
    'rs:knight_base': {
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
        skills: { hitpoints: 42, attack: 25 },
        metadata: {},
    } as NpcServerConfig,
};

describe('resolveNpcExtends', () => {
    it('lets an NPC override one field of its preset and keeps the rest', () => {
        const resolved = resolveNpcExtends(
            { extends: 'rs:knight_base', animations: { attack: 406 }, combat: { sounds: { attack: 2502 } }, metadata: {} },
            presets,
        );
        expect(resolved.animations).toEqual({ attack: 406, defend: 388, death: 836 });
        expect(resolved.combat).toEqual({ type: 'melee', attack_type: 'slash', sounds: { attack: 2502, death: 512 } });
        expect(resolved.killable).toBe(true);
    });

    it('resolves a preset that extends another preset', () => {
        const resolved = resolveNpcExtends({ extends: 'rs:black_knight_base', metadata: {} }, presets);
        expect(resolved.skills).toEqual({ hitpoints: 42, attack: 25 });
        expect(resolved.combat?.attack_type).toBe('slash');
        expect(resolved.extends).toBeUndefined();
    });

    it("replaces the preset's lists rather than merging them by index", () => {
        const resolved = resolveNpcExtends(
            { extends: 'rs:knight_base', drop_table: [{ itemKey: 'rs:ashes', frequency: 'always', amount: 1 }], metadata: {} },
            presets,
        );
        expect(resolved.drop_table).toEqual([{ itemKey: 'rs:ashes', frequency: 'always', amount: 1 }]);
    });

    it('survives a preset that extends itself', () => {
        const looping: NpcPresetConfiguration = { 'rs:loop': { extends: 'rs:loop', killable: true, metadata: {} } };
        expect(resolveNpcExtends({ extends: 'rs:loop', metadata: {} }, looping).killable).toBe(true);
    });
});

describe('npcSoundProblems', () => {
    const problemsOf = (combat: object): string[] => npcSoundProblems('rs:goblin', combat as NpcCombatServerConfig);

    it('finds nothing wrong with sounds heard 1 to 15 tiles off, 255 cycles late at most', () => {
        expect(problemsOf({ death_heard: 15, attacks: [{ sound_radius: 1, sound_delay: 255 }, { impact_sound_radius: 10 }] })).toEqual([]);
        // The target's own sound is no sound at a tile, and may be later
        expect(problemsOf({ attacks: [{ sound_delay: 300 }] })).toEqual([]);
    });

    it('refuses what the packet cannot say, of an attack, of the one that comes with it, and of a death', () => {
        expect(problemsOf({ death_heard: 16 })).toHaveLength(1);
        expect(problemsOf({ attacks: [{ sound_radius: 20 }, { along: { impact_sound_radius: 0 } }] })).toHaveLength(2);
        expect(problemsOf({ attacks: [{ sound_radius: 10, sound_delay: 256 }] })).toHaveLength(1);
    });
});

describe('loadNpcConfigurations', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'npc-config-'));
        // The preset lives in another file than the NPC that extends it
        writeFileSync(
            join(dir, 'a.json'),
            JSON.stringify({
                'rs:aggressive_knight': { extends: 'rs:knight_base', cache: { name: 'Knight' }, combat: { aggressive: true } },
            }),
        );
        writeFileSync(join(dir, 'b.json'), JSON.stringify({ presets }));
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    it("translates the NPC with its preset's words and its own on top", async () => {
        const { npcs } = await loadNpcConfigurations(dir, new NpcRegistry());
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
                    cache: { name: 'Battle mage' },
                    combat: {
                        type: 'magic',
                        spell: 'rs:fire_strike',
                        attack_range: 8,
                        attacks: [{ type: 'melee', attack_type: 'stab', weight: 3, animation: 412 }, { type: 'magic' }],
                    },
                },
                'rs:archer': { cache: { name: 'Archer' }, combat: { type: 'ranged', attack_range: 7, ammunition: 'rs:bronze_arrow' } },
            }),
        );
        const { npcs } = await loadNpcConfigurations(dir, new NpcRegistry());
        expect(npcs['rs:battle_mage'].combat?.attacks).toEqual([
            { type: 'melee', attackType: 'stab', attackRange: 1, spell: 'rs:fire_strike', animation: 412, weight: 3 },
            { type: 'magic', attackType: 'magic', attackRange: 8, spell: 'rs:fire_strike', weight: 1 },
        ]);
        expect(npcs['rs:archer'].combat?.attacks).toEqual([
            { type: 'ranged', attackType: 'ranged', attackRange: 7, ammunition: 'rs:bronze_arrow', weight: 1 },
        ]);
    });

    it('gives an NPC with a cache block an id and its definition; one that is as another, that id and its own facts', async () => {
        writeFileSync(
            join(dir, 'd.json'),
            JSON.stringify({
                'rs:shop_keeper': { cache: { name: 'Shop keeper', options: ['Talk-to', null, 'Trade', null, null] } },
                'rs:varrock_shop_keeper': { as: 'rs:shop_keeper', metadata: { shop: 'rs:varrock_general_store' } },
                'rs:guard': { cache: { name: 'Guard', transforms: { varbit: 1, varp: null, children: ['rs:shop_keeper', null] } } },
            }),
        );
        const registry = new NpcRegistry();
        const { npcs, npcIds, definitions } = await loadNpcConfigurations(dir, registry);
        const id = registry.idOf('rs:shop_keeper')!;
        expect(npcIds[id]).toBe('rs:shop_keeper');
        expect(npcs['rs:varrock_shop_keeper'].gameId).toBe(id);
        expect(npcs['rs:varrock_shop_keeper'].name).toBe('Shop keeper');
        expect(npcs['rs:varrock_shop_keeper'].metadata).toEqual({ shop: 'rs:varrock_general_store' });
        expect(definitions.get(registry.idOf('rs:guard')!)!.transforms!.children).toEqual([id, -1]);
    });

    it('refuses an as that names no NPC, and a transform into one that is not there', async () => {
        writeFileSync(
            join(dir, 'e.json'),
            JSON.stringify({
                'rs:ghost': { as: 'rs:nobody' },
                'rs:shifter': { cache: { transforms: { varbit: 1, varp: null, children: ['rs:nobody'] } } },
            }),
        );
        const failure = await loadNpcConfigurations(dir, new NpcRegistry()).catch(error => error);
        expect(failure).toBeInstanceOf(ModError);
        expect(failure.reasons.join(' | ')).toMatch(/rs:ghost is as rs:nobody, which is no NPC with a cache block/);
        expect(failure.reasons.join(' | ')).toMatch(/turns into rs:nobody, which is not an NPC/);
    });

    it("takes a mod's NPCs in its own namespace, naming only what it may see", async () => {
        const modDir = mkdtempSync(join(tmpdir(), 'npc-mod-'));
        try {
            writeFileSync(
                join(modDir, 'npcs.json'),
                JSON.stringify({ 'pack:false_knight': { as: 'rs:aggressive_knight', combat: { aggressive: false } } }),
            );
            const mod = { namespace: 'pack', dir: modDir, visible: new Set(['rs', 'pack']) };
            const { npcs } = await loadNpcConfigurations(dir, new NpcRegistry(), [mod]);
            expect(npcs['pack:false_knight'].name).toBe('Knight');
            writeFileSync(join(modDir, 'npcs.json'), JSON.stringify({ 'rs:false_knight': { cache: { name: 'The False Knight' } } }));
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod])).rejects.toThrow(/pack defines rs:false_knight in its NPCs/);
        } finally {
            rmSync(modDir, { recursive: true, force: true });
        }
    });

    it("resolves a mod's model and animations by key, and refuses keys it cannot see or that name nothing", async () => {
        const modDir = mkdtempSync(join(tmpdir(), 'npc-mod-refs-'));
        try {
            const models = new KindRegistry('models');
            const sequences = new KindRegistry('sequences');
            models.seed('gwd:general_graardor', 27660);
            sequences.seed('gwd:general_graardor_walk', 7016);
            sequences.seed('gwd:general_graardor_attack', 7018);
            sequences.seed('gwd:general_graardor_smash', 7021);
            const ref = kindRefResolver({
                models,
                sequences,
                sounds: new KindRegistry('sounds'),
                varbits: new KindRegistry('varbits'),
                varps: new KindRegistry('varps'),
                spotanims: new KindRegistry('spotanims'),
            });
            const write = (config: object) => writeFileSync(join(modDir, 'npcs.json'), JSON.stringify({ 'gwd:general_graardor': config }));
            const mod = { namespace: 'gwd', dir: modDir, visible: new Set(['rs', 'gwd']) };

            write({
                cache: {
                    name: 'General Graardor',
                    models: ['gwd:general_graardor', 'rs:model/100', 101],
                    animations: { walk: 'gwd:general_graardor_walk', stand: 808 },
                },
                animations: { attack: ['gwd:general_graardor_attack', 390], death: 'rs:sequence/836' },
            });
            const { npcs, definitions } = await loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref);
            const graardor = [...definitions.values()].find(definition => definition.name === 'General Graardor')!;
            expect(graardor.models).toEqual([27660, 100, 101]);
            expect(graardor.walkAnimation).toBe(7016);
            expect(graardor.standAnimation).toBe(808);
            expect(npcs['gwd:general_graardor'].combatAnimations).toEqual({ attack: [7018, 390], death: 836 });

            write({ cache: { name: 'Graardor', models: ['other:graardor'] } });
            const failure = await loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref).catch(error => error);
            expect(failure).toBeInstanceOf(ModError);
            expect(failure.reasons.join(' | ')).toMatch(
                /gwd names other:graardor in gwd:general_graardor's models, animations and transforms, but does not depend on other/,
            );
            write({ cache: { name: 'Graardor', models: ['gwd:nothing'] } });
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref)).rejects.toThrow(/names gwd:nothing, which is no model/);

            write({ cache: { name: 'Graardor', models: [27660] } });
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref)).rejects.toThrow(
                /names model 27660, which the 435 cache does not have: name a mod's by its key/,
            );
            write({ cache: { name: 'Graardor', animations: { walk: 'rs:sequence/9999' } } });
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref)).rejects.toThrow(
                /names rs:sequence\/9999, which is no sequence/,
            );
        } finally {
            rmSync(modDir, { recursive: true, force: true });
        }
    });

    it("resolves an attack's graphics by key, and keeps its impact's height, its room and its hits", async () => {
        const modDir = mkdtempSync(join(tmpdir(), 'npc-mod-graphics-'));
        try {
            const spotanims = new KindRegistry('spotanims');
            spotanims.seed('gwd:general_graardor_projectile', 1202);
            spotanims.seed('gwd:general_graardor_impact', 1203);
            const sequences = new KindRegistry('sequences');
            sequences.seed('gwd:general_graardor_attack', 7018);
            sequences.seed('gwd:general_graardor_smash', 7021);
            const ref = kindRefResolver({
                models: new KindRegistry('models'),
                sequences,
                sounds: new KindRegistry('sounds'),
                varbits: new KindRegistry('varbits'),
                varps: new KindRegistry('varps'),
                spotanims,
            });
            writeFileSync(
                join(modDir, 'npcs.json'),
                JSON.stringify({
                    'gwd:general_graardor': {
                        cache: { name: 'General Graardor' },
                        combat: {
                            attacks: [
                                { type: 'melee', animation: 'gwd:general_graardor_attack' },
                                {
                                    type: 'ranged',
                                    animation: 'gwd:general_graardor_smash',
                                    projectile: { launch: 'rs:spotanim/24', travel: 'gwd:general_graardor_projectile' },
                                    impact: 'gwd:general_graardor_impact',
                                    impact_height: 0,
                                    miss_impact: 85,
                                    area: { x: 2864, y: 5351, width: 14, height: 23 },
                                    min_hit: 15,
                                    max_hit: 35,
                                },
                            ],
                        },
                    },
                }),
            );
            const mod = { namespace: 'gwd', dir: modDir, visible: new Set(['rs', 'gwd']) };
            const { npcs } = await loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref);
            const [melee, smash] = npcs['gwd:general_graardor'].combat!.attacks;
            expect(melee.impactHeight).toBeUndefined();
            // An attack's own animation resolves like its graphics: a key sent raw went out as sequence 0
            expect(melee.animation).toBe(7018);
            expect(smash).toMatchObject({
                animation: 7021,
                projectile: { launch: 24, travel: 1202 },
                impact: 1203,
                impactHeight: 0,
                missImpact: 85,
                area: { x: 2864, y: 5351, width: 14, height: 23 },
                minHit: 15,
                maxHit: 35,
            });
        } finally {
            rmSync(modDir, { recursive: true, force: true });
        }
    });

    it("resolves its sounds by key or the 435's number, and refuses a sound that is neither or another mod's", async () => {
        const modDir = mkdtempSync(join(tmpdir(), 'npc-mod-sounds-'));
        try {
            const sounds = new KindRegistry('sounds');
            sounds.seed('gwd:general_graardor_attack', 3239);
            sounds.seed('gwd:general_graardor_smash', 3240);
            sounds.seed('other:roar', 3241);
            const ref = kindRefResolver({
                models: new KindRegistry('models'),
                sequences: new KindRegistry('sequences'),
                sounds,
                varbits: new KindRegistry('varbits'),
                varps: new KindRegistry('varps'),
                spotanims: new KindRegistry('spotanims'),
            });
            const write = (combat: object) =>
                writeFileSync(
                    join(modDir, 'npcs.json'),
                    JSON.stringify({ 'gwd:general_graardor': { cache: { name: 'General Graardor' }, combat } }),
                );
            const mod = { namespace: 'gwd', dir: modDir, visible: new Set(['rs', 'gwd']) };

            write({
                sounds: { attack: 'gwd:general_graardor_attack', defend: 'rs:sound/511', death: 3087 },
                attacks: [
                    { type: 'ranged', sound: 'gwd:general_graardor_attack', impact_sound: 'gwd:general_graardor_smash', miss_sound: 227 },
                ],
            });
            const { npcs } = await loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref);
            const combat = npcs['gwd:general_graardor'].combat!;
            expect(combat.sounds).toEqual({ attack: 3239, defend: 511, death: 3087 });
            expect(combat.attacks[0]).toMatchObject({ sound: 3239, impactSound: 3240, missSound: 227 });

            write({ sounds: { death: 3239 } });
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref)).rejects.toThrow(
                "gwd:general_graardor's death sound names sound 3239, which the 435 cache does not have: name a mod's by its key.",
            );
            write({ sounds: { death: 'gwd:general_graardor_roar' } });
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref)).rejects.toThrow(
                "gwd:general_graardor's death sound names gwd:general_graardor_roar, which is no sound",
            );
            write({ sounds: { death: 'other:roar' } });
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod], ref)).rejects.toThrow(
                /gwd names other:roar in .*, but does not depend on other/,
            );
        } finally {
            rmSync(modDir, { recursive: true, force: true });
        }
    });

    it("gives a mod's NPCs the lowest numbers free past the game's own, whatever their source's", async () => {
        const modDir = mkdtempSync(join(tmpdir(), 'npc-mod-numbers-'));
        try {
            writeFileSync(
                join(modDir, 'npcs.json'),
                JSON.stringify({ 'gwd:general_graardor': { cache: { name: 'General Graardor' } }, 'gwd:ork': { cache: { name: 'Ork' } } }),
            );
            const mod = { namespace: 'gwd', dir: modDir, visible: new Set(['rs', 'gwd']) };
            const registry = new NpcRegistry();
            await loadNpcConfigurations(dir, registry, [mod]);
            // In the order they load, after the fixture's own NPCs, the lowest free past the 435's 5046
            const ids = [registry.idOf('gwd:general_graardor')!, registry.idOf('gwd:ork')!];
            expect(ids[0]).toBeGreaterThanOrEqual(NATIVE_NPC_COUNT);
            expect(ids[1]).toBe(ids[0] + 1);
            expect(registry.nextFreeId).toBe(ids[1] + 1);
        } finally {
            rmSync(modDir, { recursive: true, force: true });
        }
    });

    it("lets a mod's own config add server facts to an NPC its import defines, and still refuses a real duplicate", async () => {
        const modDir = mkdtempSync(join(tmpdir(), 'npc-mod-merge-'));
        try {
            writeFileSync(join(modDir, 'imported.json'), JSON.stringify({ 'gwd:ork': { cache: { name: 'Ork', combat_level: 107 } } }));
            writeFileSync(
                join(modDir, 'bandos.json'),
                JSON.stringify({
                    'gwd:ork': { skills: { hitpoints: 110 }, combat: { aggressive: true, peaceful_to_wearers: ['gwd:bandos_boots'] } },
                }),
            );
            const mod = { namespace: 'gwd', dir: modDir, visible: new Set(['rs', 'gwd']) };
            const { npcs } = await loadNpcConfigurations(dir, new NpcRegistry(), [mod]);
            expect(npcs['gwd:ork'].name).toBe('Ork');
            expect(npcs['gwd:ork'].skills?.hitpoints).toBe(110);
            expect(npcs['gwd:ork'].combat?.peacefulToWearers).toEqual(['gwd:bandos_boots']);
            writeFileSync(join(modDir, 'bandos.json'), JSON.stringify({ 'gwd:ork': { cache: { name: 'Another ork' } } }));
            await expect(loadNpcConfigurations(dir, new NpcRegistry(), [mod])).rejects.toThrow(/gwd:ork is defined twice/);
        } finally {
            rmSync(modDir, { recursive: true, force: true });
        }
    });
});
