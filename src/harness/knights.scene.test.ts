import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The knights in `data/config/npcs/knights.json`, the melee NPCs a quest is most likely to stage: each is fought
 * through the client and must swing with its own weapon's animation and sound, take hits and die. Their stats
 * and animations come from 2004scape's configs, so each one also proves its preset was resolved: the white
 * knight's two-handed chop and the aggressive black knight's hunting are its own words over the shared preset.
 */
const PLAYER = { x: 3222, y: 3218 };
const RUNE_SCIMITAR = 1333;
const HUMAN_DEATH = 836;

describe.each([
    // Defend sounds: 2004scape's names (steel, blade3, steel2), their ids confirmed byte for byte against OSRS's cache
    ['rs:black_knight', 'Black Knight', { attack: 390, sound: 2500, defend: 15 }],
    ['rs:white_knight', 'White Knight', { attack: 406, sound: 2502, defend: 23 }],
    ['rs:renegade_knight', 'Renegade Knight', { attack: 390, sound: 2549, defend: undefined }],
    ['rs:sir_mordred', 'Sir Mordred', { attack: 390, sound: 2503, defend: 25 }],
])('%s', (key, name, expected) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let npc: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 75, strength: 75, defence: 75, hitpoints: 80 },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        npc = await scene.spawnNpc(key, { x: PLAYER.x + 1, y: PLAYER.y });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has animations the client knows', async () => {
        for (const id of [expected.attack, HUMAN_DEATH]) {
            expect((await player.animation(id)).exists).toBe(true);
        }
    });

    it('is offered for attack, fights back with its weapon, and dies', async () => {
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        expect(target).toBeDefined();
        await player.click(target.ref, 'Attack');
        const fight = await time.until({ observation: 'npc.animation', where: { animation: HUMAN_DEATH }, maxTicks: 150 });
        const seen = fight.observations;
        expect(seen.some(observation => observation.type === 'npc.animation' && observation.animation === expected.attack)).toBe(true);
        expect(seen.some(observation => observation.type === 'message.PlaySound' && observation.soundId === expected.sound)).toBe(true);
        // Struck, it sounds as its armour does (the renegade knight has no defend sound in 2004scape)
        if (expected.defend !== undefined) {
            expect(seen.some(observation => observation.type === 'message.PlaySound' && observation.soundId === expected.defend)).toBe(
                true,
            );
        }
        expect(seen.some(observation => observation.type === 'self.hit')).toBe(true);
        expect(seen.some(observation => observation.type === 'npc.animation' && observation.animation === HUMAN_DEATH)).toBe(true);
        expect(scene.truth().npcs.find(found => found.index === npc.worldIndex)?.dying ?? true).toBe(true);
    });
});

/**
 * The aggressive black knight (id 179) hunts a player who comes within five tiles, unprovoked.
 */
describe('an aggressive black knight', () => {
    let scene: Scene;
    let knight: Npc;
    let hit: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 62 });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 40, defence: 1 } });
        knight = await scene.spawnNpc('rs:black_knight_aggressive', { x: PLAYER.x + 3, y: PLAYER.y + 1 });
        const begun = await scene.begin();
        const until = await begun.time.until({ observation: 'self.hit', maxTicks: 30 });
        hit = until.observations.some(observation => observation.type === 'self.hit');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes over and attacks without being attacked first', () => {
        expect(hit).toBe(true);
        expect(scene.truth().npcs.find(npc => npc.index === knight.worldIndex)?.target).toBe('harness');
    });
});

/**
 * A guard, struck, sounds as live captures of OSRS have Varrock's: blade4 (1979), in every damaging hit recorded; its
 * id matches OSRS's sound byte for byte.
 */
describe('a guard struck', () => {
    const GUARD_STRUCK = 1979;
    let scene: Scene;
    let sounds: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 62 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 75, strength: 75, defence: 75, hitpoints: 80 },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        await scene.spawnNpc('rs:guard', { x: PLAYER.x + 1, y: PLAYER.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const guard = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Guard')!;
        await player.click(guard.ref, 'Attack');
        const fight = await time.until({ observation: 'npc.animation', where: { animation: HUMAN_DEATH }, maxTicks: 150 });
        sounds = fight.observations
            .filter(observation => observation.type === 'message.PlaySound')
            .map(observation => Number(observation.soundId));
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sounds as metal struck', () => {
        expect(sounds).toContain(GUARD_STRUCK);
    });
});
