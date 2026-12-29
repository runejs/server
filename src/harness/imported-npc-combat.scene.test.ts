import { findItem } from '@engine/config/config-handler';
import { rollAlways } from '@engine/util/rng';
import { SPELL, flightCycles, flightTicks } from '@plugins/combat/core/projectiles';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * NPCs given their combat from 2004scape by `npm run npcs:combat-2004scape`: a hill giant, which had none and was
 * "You can't attack this npc.", now fights with its own swing, block and death, and leaves big bones; a lesser demon,
 * aggressive within two tiles, comes for a player who stands near it.
 */
const id = (key: string): number => findItem(key)!.gameId;
const AT = { x: 3222, y: 3218 };

const npcAnimations = (observations: Observation[]): number[] =>
    observations.filter(observation => observation.type === 'npc.animation').map(observation => Number(observation.animation));
const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

const struck = (observations: Observation[]): boolean => observations.some(({ type }) => type === 'self.hit');
/** Some twenty-five attacks: the weakest here fails that often once in fifty thousand scenes, so a scene that ends so tells of a fault. */
const LANDS_WITHIN = 100;
/** Goes on until something strikes the player: a spell may splash, which shows no hit, and a curse shows none though it takes. */
const tillItLands = async (time: Lockstep, seen: Observation[]): Promise<void> => {
    if (!struck(seen)) {
        seen.push(...(await time.until({ observation: 'self.hit', maxTicks: LANDS_WITHIN })).observations);
    }
};

describe('a hill giant', () => {
    // Its 2006 model's own block and death (giant_update_basic), not 2004scape's for its old rig (129, 131)
    const GIANT_BLOCK = 4651;
    const GIANT_DEATH = 4653;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let fight: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 131 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            equipment: { main_hand: id('rs:rune_scimitar') },
        });
        await scene.spawnNpc('rs:hill_giant', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        const giant = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Hill Giant')!;
        await player.click(giant.ref, 'Attack');
        fight = (await time.until({ observation: 'npc.animation', where: { animation: GIANT_DEATH }, maxTicks: 120 })).observations;
        fight.push(...(await time.advance(6)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is fought, swinging and blocking with the giant's own animations", () => {
        expect(messages(fight)).not.toContain("You can't attack this npc.");
        expect(fight.some(observation => observation.type === 'npc.hit' && Number(observation.damage) > 0)).toBe(true);
        expect(npcAnimations(fight)).toEqual(expect.arrayContaining([GIANT_BLOCK]));
    });

    it('dies as a giant does, and leaves big bones', async () => {
        expect(npcAnimations(fight)).toContain(GIANT_DEATH);
        const floor = (await player.look(3)).groundItems.map(item => item.id);
        expect(floor).toContain(id('rs:bones_big'));
    });
});

describe('a lesser demon', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 133 });
        scene.placePlayer({ at: AT, skills: { attack: 40, strength: 40, defence: 40, hitpoints: 99 } });
        await scene.spawnNpc('rs:lesser_demon', { x: AT.x + 2, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.advance(15)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes for a player standing near it, with its own swing', () => {
        expect(npcAnimations(seen)).toContain(64);
        expect(struck(seen)).toBe(true);
    });
});

/**
 * An NPC from after 2004, given its combat from the OSRS wiki by `npm run npcs:combat-osrs`: an ice troll, with the
 * troll's own fighting animations (2004scape's trolls stand and walk as it does), sets upon a player beside it.
 */
describe('an ice troll', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 137 });
        scene.placePlayer({ at: AT, skills: { attack: 40, strength: 40, defence: 40, hitpoints: 99 } });
        await scene.spawnNpc('rs:ice_troll', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.advance(15)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes for a player beside it, swinging as a troll', () => {
        expect(npcAnimations(seen)).toContain(284);
        expect(struck(seen)).toBe(true);
    });
});

/**
 * A red dragon, given its colour's preset (2004scape's dragon script: a breath one turn in four, melee with its bite
 * and its head): it breathes fire at a player beside it, as the green dragon does.
 */
describe('a red dragon', () => {
    const BREATH = 84;
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 139 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 } });
        await scene.spawnNpc('rs:red_dragon', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.until({ observation: 'npc.animation', where: { animation: BREATH }, maxTicks: 80 })).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breathes fire at a player beside it', () => {
        expect(npcAnimations(seen)).toContain(BREATH);
    });
});

/**
 * A wizard, whose 2004scape script casts only Fire Strike with its max forced to 4: struck, it casts back, never for
 * more than 4.
 */
describe('a wizard', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 143 });
        scene.placePlayer({ at: AT, skills: { attack: 1, strength: 1, defence: 1, hitpoints: 99 } });
        await scene.spawnNpc('rs:wizard', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const wizard = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Wizard')!;
        await player.click(wizard.ref, 'Attack');
        seen = (await time.advance(30)).observations;
        await tillItLands(time, seen);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('casts Fire Strike back, for no more than 4', () => {
        expect(npcAnimations(seen)).toContain(711);
        const hits = seen.filter(observation => observation.type === 'self.hit').map(observation => Number(observation.damage));
        expect(hits.length).toBeGreaterThan(0);
        expect(Math.max(...hits)).toBeLessThanOrEqual(4);
    });
});

/**
 * A later copy of a goblin (1769: the goblin re-dressed, the same name, level and skeleton), given its twin's fight
 * by `npm run npcs:combat-twins`: it can be fought, as the goblin it copies.
 */
describe("a goblin's later copy", () => {
    let scene: Scene;
    let fight: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 147 });
        scene.placePlayer({ at: AT, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 99 } });
        await scene.spawnNpc('rs:goblin:1769', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const goblin = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(goblin.ref, 'Attack');
        fight = (await time.advance(12)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is fought as the goblin it copies', () => {
        expect(messages(fight)).not.toContain("You can't attack this npc.");
        expect(fight.some(observation => observation.type === 'npc.hit' && Number(observation.damage) > 0)).toBe(true);
    });
});

/**
 * NPCs given their ranged and magic attacks from live OSRS recordings (research/NPC-ATTACKS.md): a Thrower Troll
 * throws its rock (1142), a Ket-Zek casts its fire (2647) and a later dark wizard its strike (711) at a player in
 * reach.
 */
describe.each([
    ['a Thrower Troll', 'rs:thrower_troll', 1142, 99],
    ['a Ket-Zek', 'rs:ket_zek', 2647, 99],
    // Weak enough to be set upon by a level-23 wizard (an aggressive NPC leaves alone players over twice its level)
    ['a later dark wizard', 'rs:dark_wizard:3242', 711, 40],
    ['a Torcher', 'rs:torcher', 3882, 99],
    ['a Defiler', 'rs:defiler', 3920, 99],
    // Not aggressive: the player strikes first, and it fights back
    ['a pyrefiend', 'rs:pyrefiend', 1582, 99, 'Pyrefiend'],
    // r231: a ranged blow from beside the player, nothing flying
    ['a dust devil', 'rs:dust_devil', 1557, 99, 'Dust devil'],
    // Section 3f: the death spawn and gorak set upon a player; the icefiend and the tortoise's riders are struck first
    ['a death spawn', 'rs:death_spawn', 1540, 99],
    ['a gorak', 'rs:gorak', 4300, 99],
    ['an icefiend', 'rs:icefiend', 1582, 99, 'Icefiend'],
    ['a battle tortoise', 'rs:tortoise', 3954, 99, 'Tortoise'],
    // Section 3f's second table; defence 1, so a spit or a bind lands within the turns watched
    ['a blamish snail', 'rs:myre_blamish_snail', 1277, 1, 'Myre Blamish Snail'],
    ['a broodoo victim', 'rs:broodoo_victim:2499', 710, 1, 'Broodoo victim'],
    ['a giant snail', 'rs:giant_snail', 3724, 1, 'Giant snail'],
    // The Barrows tunnels' bloodworm, which stood idle with no fight: its stab (2070, by its Jagex name) at a player beside it
    ['a bloodworm', 'rs:bloodworm', 2070, 1],
    // Section 6: the gnomes' bow (190) and captured arrow; struck first, as neither sets upon a player this strong
    ['a gnome troop', 'rs:gnome_troop:2247', 190, 1, 'Gnome troop'],
    ['a Gnome Archer', 'rs:gnome_archer', 190, 1, 'Gnome Archer'],
])('%s', (_name, key, attack, defence, strikeFirst?: string) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 149 });
        // Slayer 99: some are slayer monsters a player below their level may not strike (slayer.plugin.ts)
        scene.placePlayer({ at: AT, skills: { defence, hitpoints: 99, slayer: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        if (strikeFirst) {
            const npc = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === strikeFirst)!;
            await player.click(npc.ref, 'Attack');
        }
        seen = (await time.until({ observation: 'npc.animation', where: { animation: attack }, maxTicks: 40 })).observations;
        seen.push(...(await time.advance(6)).observations);
        await tillItLands(time, seen);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('attacks with its recorded attack, and it lands', () => {
        expect(npcAnimations(seen)).toContain(attack);
        expect(struck(seen)).toBe(true);
    });
});

/**
 * The Fire Wizard's Fire Strike (1162, max 4), struck first as it is not aggressive. Its spell lands or splashes by the
 * dice, so they are fixed: each roll comes out just short of half-way, which picks it and not his Weaken. At Defence 1 the wizard's
 * roll is then the higher, for 2 of its 4; at 99 the player's is.
 */
describe.each([
    ['lands on a player with Defence 1, for 2', 1, 101, [2]],
    ['splashes on a player with Defence 99, and shows no hit', 99, 85, []],
])("a fire wizard's Fire Strike", (outcome, defence, graphic, hits) => {
    const CAST = 1162;
    let scene: Scene;
    let castAt = -1;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 149 });
        scene.placePlayer({ at: AT, skills: { defence, hitpoints: 99 } });
        await scene.spawnNpc('rs:fire_wizard', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        rollAlways(0.49);
        const wizard = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Fire Wizard')!;
        await player.click(wizard.ref, 'Attack');
        const cast = await time.until({ observation: 'npc.animation', where: { animation: CAST }, maxTicks: 20 });
        castAt = Number(cast.observations.find(({ type, animation }) => type === 'npc.animation' && animation === CAST)?.tick ?? -1);
        // One cast's flight, and not yet the next cast's
        seen = [...cast.observations, ...(await time.advance(3)).observations];
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(outcome, () => {
        expect(castAt).toBeGreaterThan(0);
        expect(seen.filter(({ type, id }) => type === 'self.graphic' && (id === 101 || id === 85)).map(({ id }) => id)).toEqual([graphic]);
        const landed = seen.filter(({ type }) => type === 'self.hit');
        expect(landed.map(({ damage }) => damage)).toEqual(hits);
        // An NPC's spell lands after its flight's whole ticks (2004scape's npc_spell_success)
        expect(landed.map(({ tick }) => Number(tick) - castAt)).toEqual(hits.map(() => flightTicks(flightCycles(SPELL, 1))));
    });
});

/**
 * An iron dragon, which in 2006 breathed from afar as well as up close (a Tip.It guide of 14 October 2006): it
 * breathes its own fire (4682 on its own rig, flying 54) at a player out of its reach.
 */
describe('an iron dragon', () => {
    const FAR_BREATH = 4682;
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 151 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 } });
        // As far off as it looks
        await scene.spawnNpc('rs:iron_dragon', { x: AT.x + 3, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.until({ observation: 'npc.animation', where: { animation: FAR_BREATH }, maxTicks: 60 })).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breathes its own fire at a player out of its reach', () => {
        expect(npcAnimations(seen)).toContain(FAR_BREATH);
    });
});

/**
 * A Skeletal Wyvern (r233 recordings): beside a player it bites (2985), swipes its tail (2986) or looses its iceball
 * (2989), one of the three each turn, and they land.
 */
describe('a Skeletal Wyvern', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 153 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 } });
        await scene.spawnNpc('rs:skeletal_wyvern', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.advance(30)).observations;
        await tillItLands(time, seen);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights with its recorded bite, tail and iceball, and they land', () => {
        expect(npcAnimations(seen).some(animation => [2985, 2986, 2989].includes(animation))).toBe(true);
        expect(struck(seen)).toBe(true);
    });
});

/**
 * A skeleton mage (2004scape's skeleton_mage.rs2), which had no combat: struck, it fights back with its swing, and one
 * turn in four, while none of the three is lowered, says "I infect your body with rot..." and casts its rot (717,
 * Weaken's cast), which does no damage and lowers the player's attack, strength and defence by 5% of each base level.
 * Once they are lowered it only swings.
 */
describe('a skeleton mage', () => {
    const ROT = 717;
    const SWING = 422;
    let scene: Scene;
    let cast: Observation[];
    let after: Observation[];
    let lowered: Record<'attack' | 'strength' | 'defence', number>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 157 });
        // Strength 20, so the player's blows are small and 5% of it is a point; magic 1, so the rot lands
        scene.placePlayer({ at: AT, skills: { attack: 60, strength: 20, defence: 60, hitpoints: 99, magic: 1 } });
        await scene.spawnNpc('rs:skeleton_mage', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const mage = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Skeleton Mage')!;
        await player.click(mage.ref, 'Attack');
        cast = [];
        // Until it takes: even one with no magic is missed now and then
        for (let casts = 0; casts < 10 && !messages(cast).includes('You feel weakened.'); casts++) {
            cast.push(...(await time.until({ observation: 'npc.animation', where: { animation: ROT }, maxTicks: 120 })).observations);
            // Its flight, then the rot has taken
            cast.push(...(await time.advance(5)).observations);
        }
        const { skills } = scene.truth().player;
        lowered = { attack: skills.attack.level, strength: skills.strength.level, defence: skills.defence.level };
        after = (await time.advance(40)).observations;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('casts its rot, saying so, and it lowers attack, strength and defence by 5% each', () => {
        expect(npcAnimations(cast)).toContain(ROT);
        expect(cast.filter(o => o.type === 'npc.chat').map(o => String((o as { text?: unknown }).text))).toContain(
            'I infect your body with rot...',
        );
        expect(messages(cast).filter(message => message === 'You feel weakened.')).toHaveLength(1);
        expect(lowered).toEqual({ attack: 57, strength: 19, defence: 57 });
    });

    it('only swings while they are lowered', () => {
        expect(npcAnimations(after)).not.toContain(ROT);
        expect(npcAnimations(after)).toContain(SWING);
    });
});

/**
 * Melzar the Mad (2004scape's melzar_the_mad.rs2), who had no combat: beside a player he sets upon, he kicks (423),
 * casts Weaken, Curse or Fire Strike (717, 718, 711), says his lines, and conjures a cabbage onto the ground near him
 * (melzar.plugin.ts).
 */
describe('Melzar the Mad', () => {
    const KICK = 423;
    const SPELLS = [717, 718, 711];
    const LINES = [
        'Feel the wrath of my feet!',
        'Let me drink my tea in peace!',
        'By the power of custard!',
        'Leave me alone, I need to feed my pet rock!',
    ];
    let scene: Scene;
    let seen: Observation[];
    let cabbages: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 163 });
        scene.placePlayer({ at: AT, skills: { defence: 70, hitpoints: 99 } });
        const melzar = await scene.spawnNpc('rs:melzar_the_mad', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.advance(100)).observations;
        // What lies within his reach, as the server keeps it (the client shows one item a tile)
        const cabbage = id('rs:cabbage');
        cabbages = 0;
        for (let dx = -7; dx <= 7; dx++) {
            for (let dy = -7; dy <= 7; dy++) {
                const at = melzar.position.clone();
                at.x += dx;
                at.y += dy;
                cabbages += melzar.instance
                    .getTileModifications(at)
                    .mods.worldItems.filter(item => item.itemId === cabbage && !item.removed).length;
            }
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('kicks, and casts his spells', () => {
        expect(npcAnimations(seen)).toContain(KICK);
        expect(npcAnimations(seen).some(animation => SPELLS.includes(animation))).toBe(true);
    });

    it('says only his own lines, and some of them', () => {
        const said = seen.filter(o => o.type === 'npc.chat').map(o => String((o as { text?: unknown }).text));
        expect(said.length).toBeGreaterThan(0);
        expect(said.filter(line => !LINES.includes(line))).toEqual([]);
    });

    it('conjures cabbages onto the ground near him', () => {
        expect(cabbages).toBeGreaterThan(0);
    });
});

/**
 * Nezikchened (2004scape's nezikchened.rs2, his fight without Legends' Quest's part), who had no combat: at a player
 * more than a tile from him he casts his flamestrike (69), and he slashes (64) one beside him, never the other way.
 */
describe.each([
    ['at a player four tiles off he casts', 4, 69, 64],
    ['at a player beside him he slashes', 1, 64, 69],
])('Nezikchened: %s', (_name, away, made, never) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 167 });
        // Not fighting back, so the player stays where they stand
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        // Three tiles across: his west edge is `away` tiles east of the player
        await scene.spawnNpc('rs:nezikchened', { x: AT.x + away, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        seen = (await time.until({ observation: 'npc.animation', where: { animation: made }, maxTicks: 40 })).observations;
        seen.push(...(await time.advance(15)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('attacks that way, and only that way', () => {
        expect(npcAnimations(seen)).toContain(made);
        expect(npcAnimations(seen)).not.toContain(never);
    });
});

/**
 * NPCs no recording shows attacking, drafted from Jagex's data (research's NPC-ATTACKS.md section 5): struck by a
 * player, each fights back with one of its drafted attacks, and it lands. These check the drafts are whole and fit
 * the NPCs; what each borrows is a guess, said in npc-combat-osrs.ts.
 */
describe.each([
    ['the Imp Champion', 'rs:imp_champion', [2954, 2955], 'Imp Champion'],
    ['the Goblin Champion', 'rs:goblin_champion', [2964], 'Goblin Champion'],
    ['the Hobgoblin Champion', 'rs:hobgoblin_champion', [2959], 'Hobgoblin Champion'],
    ['the Ghoul Champion', 'rs:ghoul_champion', [2967, 2968], 'Ghoul Champion'],
    ['the Lesser Demon Champion', 'rs:lesser_demon_champion', [4680, 4630], 'Lesser Demon Champion'],
    ['the Skeleton Champion', 'rs:skeleton_champion', [426], 'Skeleton Champion'],
    ['a zygomite', 'rs:zygomite', [3326], 'Zygomite'],
    ['the Giant Roc', 'rs:giant_roc', [5024, 5023, 5025], 'Giant Roc'],
    ['the Sea Troll Queen', 'rs:sea_troll_queen', [3991, 3992], 'Sea Troll Queen'],
    ['an abyssal guardian', 'rs:abyssal_guardian', [2187, 2186], 'Abyssal guardian'],
    ['a gnome', 'rs:gnome:2249', [191, 190], 'Gnome'],
])('%s (drafted)', (_name, key, attacks, name) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 173 });
        // Defence and magic 1, so what it throws lands
        // Slayer 99 for the zygomite, a slayer monster
        scene.placePlayer({ at: AT, skills: { defence: 1, magic: 1, hitpoints: 99, slayer: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const npc = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        seen = (await time.advance(30)).observations;
        await tillItLands(time, seen);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights with its drafted attacks, and they land', () => {
        expect(npcAnimations(seen).some(animation => attacks.includes(animation))).toBe(true);
        expect(struck(seen)).toBe(true);
    });
});
