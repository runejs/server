import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { distanceToFootprint } from '@plugins/combat/core/reach';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The weapons a quest hands out and the fights that depend on them: Excalibur wielded from the pack and swung
 * at its own speed, refused below its attack level; the Black Knight Titan, which only Excalibur can finish;
 * Delrith, whom only a player wielding Silverlight may fight.
 */
const PLAYER = { x: 3222, y: 3218 };
const EXCALIBUR = 35;
const SILVERLIGHT = 2402;
const RUNE_SCIMITAR = 1333;
const SWORD_SLASH = 390;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

const npcNamed = async (player: PlayerChannel, name: string) =>
    (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;

describe('Excalibur', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 40, strength: 40, hitpoints: 40 }, inventory: [EXCALIBUR] });
        await scene.spawnNpc('rs:black_knight', { x: PLAYER.x + 1, y: PLAYER.y });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is wielded from the pack', async () => {
        await player.click('item:0', 'Wield');
        await time.advance(1);
        expect(scene.truth().player.equipment.main_hand).toBe(EXCALIBUR);
    });

    it('swings with the sword slash every five ticks', async () => {
        await player.click((await npcNamed(player, 'Black Knight')).ref, 'Attack');
        const swings: number[] = [];
        for (let i = 0; i < 3; i++) {
            const until = await time.until({ observation: 'self.animation', where: { id: SWORD_SLASH }, maxTicks: 12 });
            const swing = until.observations.find(observation => observation.type === 'self.animation' && observation.id === SWORD_SLASH);
            expect(swing).toBeDefined();
            swings.push(swing!.tick as number);
        }
        expect(swings[1] - swings[0]).toBe(5);
        expect(swings[2] - swings[1]).toBe(5);
    });
});

describe('Excalibur below its attack level', () => {
    let scene: Scene;
    let refused: string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        scene.placePlayer({ at: PLAYER, inventory: [EXCALIBUR] });
        const { player, time } = await scene.begin();
        await player.click('item:0', 'Wield');
        refused = messages((await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 3 })).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused, with the level it needs', () => {
        expect(scene.truth().player.equipment.main_hand).toBeUndefined();
        expect(refused).toContain('You need to have an attack level of 20.');
    });
});

describe.each([
    ['a rune scimitar', RUNE_SCIMITAR, false],
    ['Excalibur', EXCALIBUR, true],
])('the Black Knight Titan struck down with %s', (_name, weapon, dies) => {
    let scene: Scene;
    let titan: Npc;
    let seen: Observation[];
    /** The titan as the killing blow left it, before the player's next swing can land */
    let afterTheBlow: { dying: boolean; hitpoints: number; maxHitpoints: number } | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            equipment: { main_hand: weapon },
        });
        titan = await scene.spawnNpc('rs:black_knight_titan', { x: PLAYER.x + 1, y: PLAYER.y });
        const { player, time } = await scene.begin();
        // One good blow from the end, so the fight is about the killing blow and not the long road to it
        setHitpoints(titan, 1);
        await player.click((await npcNamed(player, 'Black Knight Titan')).ref, 'Attack');
        seen = (await time.until({ observation: 'npc.hit', where: { hitpoints: 0 }, maxTicks: 60 })).observations;
        afterTheBlow = scene.truth().npcs.find(npc => npc.index === titan.worldIndex);
        seen = seen.concat((await time.advance(4)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(dies ? 'dies' : 'is restored to full hitpoints, and the player is told why', () => {
        const state = scene.truth().npcs.find(npc => npc.index === titan.worldIndex);
        if (dies) {
            expect(state?.dying ?? true).toBe(true);
        } else {
            // Read as the blow left it: the fight goes on, and a later swing may land before the end of the scene
            expect(state?.dying).toBe(false);
            expect(afterTheBlow?.hitpoints).toBe(afterTheBlow?.maxHitpoints);
            expect(messages(seen)).toContain('Maybe you need something more to beat the titan?');
        }
    });
});

describe.each([
    // OSRS recording 1843, t10143-10164, with it in the pack; the transcript has the one line, whether it is carried or not
    ['empty-handed', {}, "I'd better wield Silverlight first."],
    ['with Silverlight in the pack', { inventory: [SILVERLIGHT] }, "I'd better wield Silverlight first."],
    ['wielding Silverlight', { equipment: { main_hand: SILVERLIGHT } }, null],
])('attacking Delrith %s', (_name, placement, refusal) => {
    let scene: Scene;
    /** North of them in the courtyard, on the screen, and too far to be struck. */
    const AWAY = 5;
    let delrith: Npc;
    let seen: Observation[];
    /** The ticks after the click in which they were told, and in which they came to stand beside him. */
    let told = 0;
    let beside = 0;
    /** Whom they fought, in any of those ticks: a first blow may be his last. */
    const fought = new Set<string>();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 74 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 40, strength: 40, hitpoints: 40 }, ...placement });
        delrith = await scene.spawnNpc('rs:delrith', { x: PLAYER.x, y: PLAYER.y + AWAY });
        const { player, time } = await scene.begin();
        await player.click((await npcNamed(player, 'Delrith')).ref, 'Attack');
        const self = scene.world.findPlayer(scene.username)!;
        seen = [];
        for (let tick = 1; tick <= 9; tick++) {
            const { observations } = await time.advance(1);
            seen.push(...observations);
            told ||= messages(observations).some(message => message === refusal) ? tick : 0;
            beside ||= distanceToFootprint(self, delrith) === 1 ? tick : 0;
            const { target } = scene.truth().player.combat;
            if (target) {
                fought.add(target);
            }
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(refusal ? 'is refused with the game words, once they stand beside him' : 'is a fight', () => {
        if (refusal) {
            expect(messages(seen)).toContain(refusal);
            expect([...fought]).toEqual([]);
            // They go up to him first
            expect(beside).toBeGreaterThan(1);
            expect(told).toBe(beside);
        } else {
            expect([...fought]).toEqual(['rs:delrith']);
            expect(seen.some(observation => observation.type === 'npc.hit')).toBe(true);
        }
        expect(delrith.worldIndex).toBeGreaterThan(0);
    });
});
