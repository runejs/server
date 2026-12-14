import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The specials of the dragon weapons and Excalibur, through the client. A swing special is armed with the tab's
 * button and is the next blow; Sanctuary and Rampage happen at the click. Each takes its share of the bar
 * (varp 300, in tenths of a percent) and shows its own animation and graphic.
 */
const PLAYER = { x: 3222, y: 3218 };
const GOBLIN_TILE = { x: 3223, y: 3218 };
const COMBAT_TAB = 0;
const SPECIAL_BUTTON = 10;
const SPECIAL_ENERGY_VARP = 300;
const LEVEL = 70;

const clickSpecial = async (player: PlayerChannel, time: Lockstep, tab: number, button = SPECIAL_BUTTON): Promise<void> => {
    await player.openTab(COMBAT_TAB);
    await time.advance(1);
    await player.click(`widget:${(tab << 16) | button}`);
};

const goblin = async (player: PlayerChannel) =>
    (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;

describe.each([
    ['Shatter, the dragon mace', { weapon: 1434, tab: 88, animation: 1060, graphic: 251, energy: 25, damages: true }],
    ['Sever, the dragon scimitar', { weapon: 4587, tab: 81, animation: 1872, graphic: 347, energy: 55, damages: true }],
    ['Powerstab, the dragon 2h sword', { weapon: 7158, tab: 82, animation: 3157, graphic: 559, energy: 60, damages: true }],
    ['Shove, the dragon spear', { weapon: 1249, tab: 87, animation: 1064, graphic: 253, energy: 25, damages: false }],
])('%s', (_name, expected) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let seen: Observation[];
    let goblinIndex: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: LEVEL, strength: LEVEL, defence: LEVEL, hitpoints: LEVEL },
            equipment: { main_hand: expected.weapon },
        });
        goblinIndex = (await scene.spawnNpc('rs:goblin', GOBLIN_TILE)).worldIndex;
        ({ player, time } = await scene.begin());
        await clickSpecial(player, time, expected.tab);
        await player.click((await goblin(player)).ref, 'Attack');
        seen = (await time.until({ observation: 'self.animation', where: { id: expected.animation }, maxTicks: 8 })).observations;
        seen.push(...(await time.advance(1)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has an animation the client knows', async () => {
        expect((await player.animation(expected.animation)).exists).toBe(true);
    });

    it('is the armed blow, with its animation and graphic', () => {
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === expected.animation)).toBe(true);
        expect(seen.some(observation => observation.type === 'self.graphic' && observation.id === expected.graphic)).toBe(true);
    });

    it('takes its share of the bar', async () => {
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(1000 - expected.energy * 10);
    });

    it(expected.damages ? 'strikes the goblin' : 'stuns the goblin without striking it', () => {
        const struck = seen.some(observation => observation.type === 'npc.hit' && observation.index === goblinIndex);
        expect(struck).toBe(expected.damages);
        if (!expected.damages) {
            expect(scene.truth().npcs.find(npc => npc.index === goblinIndex)?.frozen).toBe(true);
        }
    });
});

/**
 * Shove pushes what it stuns a tile straight back, as the client draws it, and the stun holds it there.
 */
describe("Shove's knock-back", () => {
    const DRAGON_SPEAR = 1249;
    const SPEAR_TAB = 87;
    const STUN_TICKS = 3;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblinIndex: number;
    let pushedTo: { x: number; y: number } | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 104 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: LEVEL, strength: LEVEL, defence: LEVEL, hitpoints: LEVEL },
            equipment: { main_hand: DRAGON_SPEAR },
        });
        goblinIndex = (await scene.spawnNpc('rs:goblin', GOBLIN_TILE)).worldIndex;
        ({ player, time } = await scene.begin());
        await clickSpecial(player, time, SPEAR_TAB);
        await player.click((await goblin(player)).ref, 'Attack');
        await time.until({ observation: 'self.animation', where: { id: 1064 }, maxTicks: 8 });
        await time.advance(1);
        pushedTo = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === goblinIndex)?.at;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('pushes the goblin a tile straight away from the spear', () => {
        expect(pushedTo).toMatchObject({ x: GOBLIN_TILE.x + 1, y: GOBLIN_TILE.y });
        expect(scene.truth().npcs.find(npc => npc.index === goblinIndex)?.position).toMatchObject({
            x: GOBLIN_TILE.x + 1,
            y: GOBLIN_TILE.y,
        });
    });

    it('holds it there while the stun lasts', async () => {
        await time.advance(STUN_TICKS - 2);
        const at = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === goblinIndex)?.at;
        expect(at).toMatchObject({ x: GOBLIN_TILE.x + 1, y: GOBLIN_TILE.y });
    });
});

describe('Sanctuary, the Excalibur special', () => {
    const EXCALIBUR = 35;
    let scene: Scene;
    let player: PlayerChannel;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 102 });
        scene.placePlayer({ at: PLAYER, skills: { attack: LEVEL, defence: LEVEL }, equipment: { main_hand: EXCALIBUR } });
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        await clickSpecial(player, time, 81);
        seen = (await time.advance(2)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('happens at the click, with its animation and graphic', () => {
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === 1168)).toBe(true);
        expect(seen.some(observation => observation.type === 'self.graphic' && observation.id === 247)).toBe(true);
    });

    it("is shouted, in the chatbox under the player's name", async () => {
        const line = (await player.look(1)).chat.find(entry => entry.text.toLowerCase() === 'for camelot!');
        expect(line?.name?.toLowerCase()).toContain('harness');
    });

    it('raises Defence eight over the base, for the whole bar', async () => {
        expect(scene.truth().player.skills.defence.level).toBe(LEVEL + 8);
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(0);
    });
});

describe('Rampage, the dragon battleaxe special', () => {
    const DRAGON_BATTLEAXE = 1377;
    let scene: Scene;
    let player: PlayerChannel;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 103 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: LEVEL, strength: LEVEL, defence: LEVEL, ranged: LEVEL, magic: LEVEL },
            equipment: { main_hand: DRAGON_BATTLEAXE },
        });
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        await clickSpecial(player, time, 75);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a tenth from Attack, Defence, Ranged and Magic and gives Strength ten and a quarter of it', async () => {
        const { skills } = scene.truth().player;
        const drained = LEVEL - Math.floor(LEVEL / 10);
        for (const skill of ['attack', 'defence', 'ranged', 'magic']) {
            expect(skills[skill].level).toBe(drained);
        }
        expect(skills.strength.level).toBe(LEVEL + 10 + Math.floor((4 * Math.floor(LEVEL / 10)) / 4));
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(0);
    });
});

/**
 * Chain-hit, the rune thrownaxe's special, in Barbarian Village's multi-way ground: the axe strikes the goblin it
 * is thrown at and springs to the one beside it, a tenth of the bar for each.
 */
describe('Chain-hit, the rune thrownaxe special, among goblins', () => {
    const RUNE_THROWNAXE = 805;
    const FIELD = { x: 3080, y: 3424 };
    let scene: Scene;
    let player: PlayerChannel;
    let seen: Observation[];
    let first: number;
    let second: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 104 });
        scene.placePlayer({
            at: FIELD,
            skills: { ranged: LEVEL, hitpoints: LEVEL },
            equipment: { main_hand: { itemId: RUNE_THROWNAXE, amount: 20 } },
        });
        first = (await scene.spawnNpc('rs:goblin', { x: FIELD.x + 3, y: FIELD.y })).worldIndex;
        second = (await scene.spawnNpc('rs:goblin', { x: FIELD.x + 5, y: FIELD.y + 1 })).worldIndex;
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        await clickSpecial(player, time, 91, 8);
        const target = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === first)!;
        await player.click(target.ref, 'Attack');
        seen = (await time.until({ observation: 'self.animation', where: { id: 1068 }, maxTicks: 8 })).observations;
        seen.push(...(await time.advance(6)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is thrown with its own animation, which the client knows', async () => {
        expect((await player.animation(1068)).exists).toBe(true);
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === 1068)).toBe(true);
    });

    it('strikes both goblins, a tenth of the bar each', async () => {
        for (const index of [first, second]) {
            expect(seen.some(observation => observation.type === 'npc.hit' && observation.index === index)).toBe(true);
        }
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(800);
    });
});

/**
 * Soulshot, the Seercull's special: the whole bar for an arrow that lowers the target's Magic by what it dealt.
 */
describe('Soulshot, the Seercull special, on a dark wizard', () => {
    const SEERCULL = 6724;
    const BRONZE_ARROWS = { itemId: 882, amount: 20 };
    let scene: Scene;
    let player: PlayerChannel;
    let wizard: number;
    let seen: Observation[];
    let magicBefore: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 99, hitpoints: 99, defence: 99 },
            equipment: { main_hand: SEERCULL, quiver: BRONZE_ARROWS },
            settings: { autoRetaliateEnabled: false },
        });
        wizard = (await scene.spawnNpc('rs:dark_wizard', { x: PLAYER.x + 4, y: PLAYER.y }, 'WEST', { respawn: false })).worldIndex;
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        magicBefore = scene.truth().npcs.find(npc => npc.index === wizard)!.skills.magic;
        await clickSpecial(player, time, 77, 8);
        const target = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === wizard)!;
        await player.click(target.ref, 'Attack');
        seen = (await time.until({ observation: 'npc.hit', where: { index: wizard }, maxTicks: 12 })).observations;
        seen.push(...(await time.advance(1)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes the whole bar, with its own launch graphic', async () => {
        expect(seen.some(observation => observation.type === 'self.graphic' && observation.id === 472)).toBe(true);
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(0);
    });

    it("lowers the wizard's Magic by the damage it dealt", () => {
        const hit = seen.find(observation => observation.type === 'npc.hit' && observation.index === wizard)!;
        const magic = scene.truth().npcs.find(npc => npc.index === wizard)!.skills.magic;
        expect(magic).toBe(Math.max(0, magicBefore - Number(hit.damage)));
    });
});
