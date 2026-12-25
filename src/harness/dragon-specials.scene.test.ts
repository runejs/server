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

interface Special {
    weapon: number;
    tab: number;
    button?: number;
    animation: number;
    graphic: number;
    /** The graphic is on whom it strikes. */
    onTarget?: boolean;
    sound: number;
    energy: number;
    /** Stuns, and does no damage. */
    harmless?: boolean;
}

describe.each([
    ['Shatter, the dragon mace', { weapon: 1434, tab: 88, animation: 1060, graphic: 251, sound: 2541, energy: 25 }],
    ['Sever, the dragon scimitar', { weapon: 4587, tab: 81, animation: 1872, graphic: 347, sound: 2540, energy: 55 }],
    ['Powerstab, the dragon 2h sword', { weapon: 7158, tab: 82, animation: 3157, graphic: 559, sound: 2530, energy: 60 }],
    ['Shove, the dragon spear', { weapon: 1249, tab: 87, animation: 1064, graphic: 253, sound: 2544, energy: 25, harmless: true }],
    ['Cleave, the dragon longsword', { weapon: 1305, tab: 81, animation: 1058, graphic: 248, sound: 2529, energy: 25 }],
    ['Puncture, the dragon dagger', { weapon: 1215, tab: 89, animation: 1062, graphic: 252, sound: 2537, energy: 25 }],
    ['Sweep, the dragon halberd', { weapon: 3204, tab: 84, button: 8, animation: 1203, graphic: 282, sound: 2533, energy: 30 }],
    ['Impale, the rune claws', { weapon: 3101, tab: 78, animation: 923, graphic: 274, sound: 2534, energy: 25 }],
    ['Weaken, Darklight', { weapon: 6746, tab: 81, animation: 2890, graphic: 483, sound: 225, energy: 50 }],
    ['Backstab, the bone dagger', { weapon: 8872, tab: 89, animation: 4198, graphic: 704, sound: 1084, energy: 75 }],
    ['Clobber, the dragon axe', { weapon: 6739, tab: 75, animation: 2876, graphic: 479, sound: 2531, energy: 100 }],
    [
        'Energy Drain, the abyssal whip',
        { weapon: 4151, tab: 93, button: 8, animation: 1658, graphic: 341, onTarget: true, sound: 2713, energy: 50 },
    ],
] as [string, Special][])('%s', (_name, expected) => {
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
        await clickSpecial(player, time, expected.tab, expected.button);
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

    it('is the armed blow, with its animation, graphic and sound', () => {
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === expected.animation)).toBe(true);
        // One on whom it strikes is not on the attacker (core/specials.test.ts has it on the target)
        const graphics = seen.filter(({ type, id }) => type === 'self.graphic' && id === expected.graphic);
        expect(graphics).toHaveLength(expected.onTarget ? 0 : 1);
        const heard = seen.filter(({ type, soundId }) => type === 'message.PlaySound' && soundId === expected.sound);
        expect(heard).toHaveLength(1);
    });

    it('takes its share of the bar', async () => {
        expect((await player.varp(SPECIAL_ENERGY_VARP)).value).toBe(1000 - expected.energy * 10);
    });

    it(expected.harmless ? 'does not strike the goblin' : 'strikes the goblin', () => {
        const struck = seen.some(observation => observation.type === 'npc.hit' && observation.index === goblinIndex);
        expect(struck).toBe(!expected.harmless);
    });
});

/**
 * Shove pushes what it stuns a tile straight back, as the client draws it, and the stun holds it there for five ticks, after which it
 * turns on whoever shoved it.
 */
describe("Shove's knock-back", () => {
    const DRAGON_SPEAR = 1249;
    const SPEAR_TAB = 87;
    const STUN_TICKS = 5;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let pushedTo: { x: number; y: number } | undefined;
    let shoved: number;
    let turned: number | undefined;
    let position: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 104 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: LEVEL, strength: LEVEL, defence: LEVEL, hitpoints: LEVEL },
            equipment: { main_hand: DRAGON_SPEAR },
        });
        const { worldIndex } = await scene.spawnNpc('rs:goblin', GOBLIN_TILE, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        await clickSpecial(player, time, SPEAR_TAB);
        await player.click((await goblin(player)).ref, 'Attack');
        shoved = (await time.until({ observation: 'self.animation', where: { id: 1064 }, maxTicks: 8 })).tick;
        await time.advance(1);
        pushedTo = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === worldIndex)?.at;
        // The shover leaves it at that
        scene.world.findPlayer(scene.username)!.interaction.cancel();
        const shovedGoblin = () => scene.truth().npcs.find(npc => npc.index === worldIndex)!;
        for (let tick = 0; tick < 2 * STUN_TICKS && turned === undefined; tick++) {
            await time.advance(1);
            turned = shovedGoblin().target === scene.username ? scene.world.currentTick : undefined;
        }
        position = shovedGoblin().position;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('pushes the goblin a tile straight away from the spear', () => {
        expect(pushedTo).toMatchObject({ x: GOBLIN_TILE.x + 1, y: GOBLIN_TILE.y });
    });

    it('holds it there for five ticks, and then it turns on the player', () => {
        expect(turned).toBe(shoved + STUN_TICKS);
        expect(position).toMatchObject({ x: GOBLIN_TILE.x + 1, y: GOBLIN_TILE.y });
    });
});

/** A player is pushed and held as a monster is. */
describe('Shove on a player in the Wilderness', () => {
    const DRAGON_SPEAR = 1249;
    const SPEAR_TAB = 87;
    const STUN_TICKS = 5;
    const FIRST = { x: 3090, y: 3530 };
    const SECOND = { x: 3091, y: 3530 };
    const SKILLS = { attack: LEVEL, strength: LEVEL, defence: LEVEL, hitpoints: LEVEL };

    it('pushes them a tile, and holds them for five ticks', async () => {
        const scene = await Scene.create({ seed: 105 });
        try {
            scene.placePlayer({ at: FIRST, skills: SKILLS, equipment: { main_hand: DRAGON_SPEAR } });
            scene.placeSecondPlayer({ at: SECOND, skills: SKILLS, settings: { autoRetaliateEnabled: false } });
            const { player, second, time } = await scene.begin();
            const at = () => scene.truthOf(scene.secondUsername).player.position;
            await clickSpecial(player, time, SPEAR_TAB);
            const other = (await player.look(3)).entities.find(
                ({ type, name }) => type === 'player' && name?.toLowerCase() === scene.secondUsername,
            )!;
            await player.click(other.ref, 'Attack');
            const { tick: shoved } = await time.until({ observation: 'self.animation', where: { id: 1064 }, maxTicks: 8 });
            await time.advanceAll(1);
            const pushedTo = { ...at() };
            const shown = (await second!.look(1)).self.position;
            let walked: number | undefined;
            for (let tick = 0; tick < 2 * STUN_TICKS && walked === undefined; tick++) {
                await second!.clickTile(SECOND.x + 4, SECOND.y);
                await time.advanceAll(1);
                walked = at().x === SECOND.x + 1 ? undefined : scene.world.currentTick;
            }
            expect(pushedTo).toMatchObject({ x: SECOND.x + 1, y: SECOND.y });
            expect(shown).toMatchObject({ x: SECOND.x + 1, y: SECOND.y });
            expect(walked).toBeGreaterThanOrEqual(shoved + STUN_TICKS);
            expect(walked).toBeLessThanOrEqual(shoved + STUN_TICKS + 1);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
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

/** Clobber takes from the target's Defence and Magic what it took from its hitpoints. */
describe('Clobber, the dragon axe special, on a dark wizard', () => {
    let scene: Scene;
    let before: Record<string, number>;
    let after: Record<string, number>;
    let dealt = 0;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 107 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 99, strength: LEVEL, hitpoints: 99, defence: 99 },
            equipment: { main_hand: 6739 },
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(PLAYER);
        const wizard = (await scene.spawnNpc('rs:dark_wizard', GOBLIN_TILE, 'WEST', { respawn: false })).worldIndex;
        const { player, time } = await scene.begin();
        const skills = () => ({ ...scene.truth().npcs.find(npc => npc.index === wizard)!.skills }) as Record<string, number>;
        before = skills();
        await clickSpecial(player, time, 75);
        await player.click(`npc:${wizard}`, 'Attack');
        const { observations } = await time.until({ observation: 'npc.hit', where: { index: wizard }, maxTicks: 12 });
        dealt = Number(observations.find(({ type, index }) => type === 'npc.hit' && index === wizard)!.damage);
        after = skills();
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lowers Defence and Magic by the damage it dealt', () => {
        expect(dealt).toBeGreaterThan(0);
        expect([after.defence, after.magic]).toEqual([Math.max(0, before.defence - dealt), Math.max(0, before.magic - dealt)]);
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
