import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { type Song, SongRegistry } from '@engine/config/song-registry';
import { JingleEvents, JinglesFileSchema, namedGameJingles } from './jingles';

describe('jingles', () => {
    const jingle = (key: string, id: number): Song => ({ key, id, name: key, archive: 'jingle' });
    const known: Record<string, Song> = {
        'rs:advance_attack': jingle('rs:advance_attack', 29),
        'rs:advance_attack2': jingle('rs:advance_attack2', 30),
        'rs:advance_agility': jingle('rs:advance_agility', 28),
        'rs:quest_complete_1': jingle('rs:quest_complete_1', 152),
        'rs:quest_complete_2': jingle('rs:quest_complete_2', 153),
        'rs:quest_complete_3': jingle('rs:quest_complete_3', 154),
        'rs:death2': jingle('rs:death2', 90),
        'rs:lightwalk': { key: 'rs:lightwalk', id: 74, name: 'Lightwalk', archive: 'song' },
    };
    const findSong = (key: string): Song | null => known[key] ?? null;
    const events = JingleEvents.load(
        JinglesFileSchema.parse({
            levelUp: {
                attack: { jingle: 'rs:advance_attack', unlockJingle: 'rs:advance_attack2', unlockLevels: [5, 10] },
                agility: { jingle: 'rs:advance_agility' },
            },
            questComplete: [
                { jingle: 'rs:quest_complete_1', weight: 2 },
                { jingle: 'rs:quest_complete_2', weight: 1 },
                { jingle: 'rs:quest_complete_3', weight: 1 },
            ],
            death: 'rs:death2',
        }),
        findSong,
    );

    it("plays a skill's jingle on a level, and its other one on a level that unlocks something", () => {
        expect(events.levelUp('attack', 2)).toBe('rs:advance_attack');
        expect(events.levelUp('attack', 5)).toBe('rs:advance_attack2');
        expect(events.levelUp('attack', 6)).toBe('rs:advance_attack');
        expect(events.levelUp('attack', 10)).toBe('rs:advance_attack2');
        expect(events.levelUp('agility', 50)).toBe('rs:advance_agility');
        expect(events.levelUp('fishing', 2)).toBeNull();
    });

    it('picks a quest-complete jingle by weight: the first half the time, the others a quarter each', () => {
        expect([0, 0.49, 0.5, 0.74, 0.75, 0.999].map(roll => events.questComplete(roll))).toEqual([
            'rs:quest_complete_1',
            'rs:quest_complete_1',
            'rs:quest_complete_2',
            'rs:quest_complete_2',
            'rs:quest_complete_3',
            'rs:quest_complete_3',
        ]);
    });

    it('plays the death jingle', () => expect(events.death()).toBe('rs:death2'));

    it('refuses a key that is no jingle, a skill that does not exist, and unlock levels with no jingle for them', () => {
        expect(() => JingleEvents.load(JinglesFileSchema.parse({ death: 'rs:lightwalk' }), findSong)).toThrow(
            'death names rs:lightwalk, which is no jingle',
        );
        expect(() => JinglesFileSchema.parse({ levelUp: { hunter: { jingle: 'rs:advance_attack' } } })).toThrow('keyed by skill');
        expect(() => JinglesFileSchema.parse({ levelUp: { attack: { jingle: 'rs:advance_attack', unlockLevels: [5] } } })).toThrow(
            'unlockLevels needs an unlockJingle',
        );
    });

    describe("the game's jingles.json", () => {
        const file = JinglesFileSchema.parse(JSON.parse(readFileSync('data/config/music/jingles.json', 'utf8')));
        const regions = JSON.parse(readFileSync('data/config/music/musicRegions.json', 'utf8')).musicRegions;
        const registry = new SongRegistry(regions, [], 'data/music', 'cache', namedGameJingles(file));
        const game = JingleEvents.load(file, key => registry.find(key));
        const idOf = (key: string | null): number | undefined => (key ? registry.find(key)?.id : undefined);

        it('knows every jingle the plugins play by a name spelled out: a wrong one is silent', () => {
            const files = (dir: string): string[] =>
                readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
                    entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : [],
                );
            const played = files('src/plugins').flatMap(file =>
                [...readFileSync(file, 'utf8').matchAll(/\.jingle\('([^']+)'\)/g)].map(([, key]) => `${file}: ${key}`),
            );
            expect(played.length).toBeGreaterThan(1);
            expect(played.filter(line => !registry.find(line.split(': ')[1]))).toEqual([]);
        });

        it("names every event's jingle, by the jingle id space's names", () => {
            expect(idOf('rs:advance_attack')).toBe(29);
            expect(idOf('rs:quest_complete_1')).toBe(152);
            expect(idOf(game.death())).toBe(90);
        });

        it("plays Strength's and Hitpoints' second jingles as OSRS does: 66 and 48, not 2004scape's file names", () => {
            expect(idOf(file.levelUp.strength.unlockJingle!)).toBe(66);
            expect(idOf(file.levelUp.hitpoints.unlockJingle!)).toBe(48);
        });

        it('has a jingle for every skill the server has', () => {
            for (const skill of ['attack', 'strength', 'magic', 'agility', 'slayer', 'farming', 'runecrafting', 'construction']) {
                expect(registry.find(game.levelUp(skill, 2)!)?.archive).toBe('jingle');
            }
            // Magic's level 3 unlocks a spell (2004scape's list): its other jingle
            expect(idOf(game.levelUp('magic', 3))).toBe(52);
            expect(idOf(game.levelUp('magic', 4))).toBe(51);
        });

        it("plays Slayer's, Farming's and Prayer's second jingles at their 2006 unlocks", () => {
            // Lost City 377's list, and cave horrors (58), which came after it; Lost City leaves dark beasts (90) out
            expect(idOf(game.levelUp('slayer', 85))).toBe(62);
            expect(idOf(game.levelUp('slayer', 58))).toBe(62);
            expect(idOf(game.levelUp('slayer', 90))).toBe(62);
            expect(idOf(game.levelUp('slayer', 86))).toBe(61);
            // Every level with an unlock box has the second jingle
            const boxes = Object.keys(JSON.parse(readFileSync('data/config/level-unlocks.json', 'utf8')).slayer).map(Number);
            expect(file.levelUp.slayer.unlockLevels).toEqual(boxes);
            // Lost City's barley (3); OSRS's scarecrow (23) over Lost City; nothing at 37, where OSRS plays the first too
            expect(idOf(game.levelUp('farming', 3))).toBe(11);
            expect(idOf(game.levelUp('farming', 23))).toBe(11);
            expect(idOf(game.levelUp('farming', 37))).toBe(10);
            // Lost City's Smite (52)
            expect(idOf(game.levelUp('prayer', 52))).toBe(56);
        });

        it("plays Construction's second jingle at every tenth level, as recorded (156 level-ups), its first at every other", () => {
            for (const level of [10, 40, 90]) {
                expect(idOf(game.levelUp('construction', level))).toBe(32);
            }
            for (const level of [2, 25, 41, 98]) {
                expect(idOf(game.levelUp('construction', level))).toBe(31);
            }
        });

        it('ships no unlock list marked a guess', () => {
            for (const entry of Object.values(file.levelUp)) {
                expect(entry.note ?? '').not.toMatch(/guess/i);
            }
        });

        it('says where every unlock list comes from', () => {
            for (const [skill, entry] of Object.entries(file.levelUp)) {
                if (entry.unlockJingle) {
                    expect([skill, entry.note]).toEqual([skill, expect.any(String)]);
                }
            }
        });

        it('refuses a jingle name that a song already has', () => {
            expect(() => new SongRegistry(regions, [], 'data/music', 'cache', [{ id: 1, name: 'lightwalk' }])).toThrow(
                'jingle 1 is named rs:lightwalk, which song 74 already is',
            );
        });
    });
});
