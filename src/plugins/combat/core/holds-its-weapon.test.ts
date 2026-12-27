import { readFileSync } from 'fs';
import { join } from 'path';
import { type NpcDetails, loadNpcConfigurations } from '@engine/config/npc-config';
import { NpcRegistry } from '@engine/config/npc-registry';
import { Filestore } from '@runejs/filestore';

/** What holds the weapon of this model may strike and block with, by Jagex's names for the movements and by all that are recorded with one. */
const WEAPONS: [weapon: string, model: number, strikes: number[], blocks: number[]][] = [
    ['longsword', 518, [386, 390, 401], [388, 403, 1156]],
    ['short sword', 519, [386, 390], [387, 388, 1156]],
    ['mace', 502, [401], [403, 404]],
    ['battleaxe', 550, [394, 395, 401], [397, 398, 399, 404]],
    ['spear', 540, [428, 429], [430, 431]],
    ['halberd', 555, [414, 428, 440], [430]],
    ['crossbow', 508, [427], [425, 1156]],
];

/**
 * Forty-seven guards of Varrock and Falador with a sword and a shield stabbed as with a staff, and others hit with the fist round the weapon in their
 * hand (plans/server/review/fights-ours-alone.md, 27 December 2026).
 */
describe('a fighter strikes with what it holds', () => {
    let npcs: Record<string, NpcDetails>;
    const modelsOf = (id: number): number[] => {
        const { model } = store.configStore.npcStore.getNpc(id) as unknown as { model?: { models?: number[] } };
        return model?.models ?? [];
    };
    const store = new Filestore('cache', { xteas: {} });

    beforeAll(async () => {
        ({ npcs } = await loadNpcConfigurations(
            join('data', 'config', 'npcs'),
            new NpcRegistry(JSON.parse(readFileSync(join('data', 'config', 'npc-registry.json'), 'utf8'))),
        ));
    });

    const strikesOf = ({ combatAnimations, combat }: NpcDetails) =>
        [combatAnimations?.attack ?? [], ...(combat?.attacks ?? []).map(({ animation }) => animation ?? [])].flat();

    it.each(WEAPONS)('a %s', (_, model, strikes, blocks) => {
        // The Battle Mages' own kinds and those of quests not yet built have no level or no fight here
        const holders = Object.values(npcs).filter(
            ({ gameId, combat, combatLevel }) => combat && combatLevel && modelsOf(gameId).includes(model),
        );
        expect(holders.length).toBeGreaterThan(0);
        const wrong = holders
            .filter(
                npc =>
                    strikesOf(npc).some(strike => !strikes.includes(strike)) || !blocks.includes(npc.combatAnimations?.defend ?? blocks[0]),
            )
            .map(npc => `${npc.key}: ${strikesOf(npc)} / ${npc.combatAnimations?.defend}`);
        expect(wrong).toEqual([]);
    });

    it.each<[why: string, keys: string[], animations: object, sounds: object]>([
        ['a man blocks bare-handed, 1,320 of 1,320', ['rs:man', 'rs:man:0', 'rs:man:1'], { attack: 422, defend: 425 }, { defend: 513 }],
        [
            'market guards, 172 blows, and struck eight times of eight',
            ['rs:market_guard:2236'],
            { attack: 401, defend: 388 },
            { attack: 2547, defend: 1979 },
        ],
        ['a guard with an axe and a shield', ['rs:guard:3230', 'rs:guard:3241'], { attack: 395, defend: 397 }, { attack: 2497 }],
        [
            'Black Guards, struck sixteen times of sixteen, and those in their armour',
            ['rs:black_guard', 'rs:black_guard:2131', 'rs:black_guard:2132', 'rs:black_guard:2133', 'rs:guard:3'],
            { attack: 99 },
            { attack: 417, defend: 15, death: 418 },
        ],
        ['a hellhound does not die with a man’s cry', ['rs:hellhound', 'rs:hellhound:3586'], {}, { attack: 488, defend: 487, death: 485 }],
        ['a gorak, struck 25 times of 25', ['rs:gorak'], {}, { defend: 2869, death: 2868 }],
        ['a swarm bites with 1, 43 of 43', ['rs:swarm'], { attack: 1 }, { attack: 819 }],
        [
            'a Broodoo victim cries as a man, 60 of 60',
            ['rs:broodoo_victim:2499', 'rs:broodoo_victim:2501', 'rs:broodoo_victim:2503'],
            {},
            { defend: 513 },
        ],
    ])('%s', (_, keys, animations, sounds) => {
        for (const key of keys) {
            const { combatAnimations, combat } = npcs[key];
            expect([key, { ...combatAnimations, attack: [combatAnimations?.attack ?? []].flat()[0] }]).toEqual([
                key,
                expect.objectContaining(animations),
            ]);
            expect([key, combat?.sounds]).toEqual([key, expect.objectContaining(sounds)]);
        }
    });

    // An empty world's times, double those recorded in OSRS: 42 metal dragons gone for 30 ticks (Lost City 289 has 60), the villagers for 50
    it.each([
        ['rs:iron_dragon', 60],
        ['rs:steel_dragon', 60],
        ['rs:bronze_dragon', 60],
        ['rs:blue_dragon', 60],
        ['rs:barbarian:3250', 100],
        ['rs:barbarian:3253', 100],
        ['rs:barbarian:3263', 100],
    ])('%s comes back after %i ticks', (key, ticks) => {
        expect(npcs[key].respawnTime).toBe(ticks);
    });

    it('has the Broodoo victims’ spell heard where it lands, and their poisoned one block bare-handed', () => {
        for (const id of [2499, 2501, 2503]) {
            expect(npcs[`rs:broodoo_victim:${id}`].combat?.attacks).toEqual([
                expect.objectContaining({ impactSound: 1266, missSound: 227 }),
            ]);
        }
        expect(npcs['rs:broodoo_victim:2499'].combatAnimations?.defend).toBe(425);
    });
});
