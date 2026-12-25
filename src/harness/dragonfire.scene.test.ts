import { Position } from '@engine/world/position';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A green dragon's breath through the client, by 2004scape's rules: about one turn in four at melee range is
 * fire instead of a bite. Unprotected it burns for up to fifty; the anti-dragon shield holds it to five; an
 * antifire potion takes fifteen off what is left, so with the shield the fire does nothing.
 */
const PLAYER = { x: 3222, y: 3218 };
const DRAGON_TILE = { x: 3223, y: 3216 };
const ANTI_DRAGON_SHIELD = 1540;
const ANTIFIRE_4 = 2452;
const BREATH = 84;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

/**
 * Waits for the dragon's first breath and returns what was seen in its tick, and the damage of its burn, which shows the tick after.
 */
const firstBreath = async (time: Lockstep): Promise<{ seen: Observation[]; damage: number }> => {
    const until = await time.until({ observation: 'npc.animation', where: { animation: BREATH }, maxTicks: 120 });
    const breath = until.observations.find(observation => observation.type === 'npc.animation' && observation.animation === BREATH);
    expect(breath).toBeDefined();
    expect(until.observations.filter(observation => observation.type === 'self.hit' && observation.tick === breath!.tick)).toEqual([]);
    const hit = (await time.advance(1)).observations.find(observation => observation.type === 'self.hit');
    expect(hit).toBeDefined();
    return { seen: until.observations.filter(observation => observation.tick === breath!.tick), damage: Number(hit!.damage) };
};

describe.each([
    [
        'unprotected',
        { equipment: {}, drinkAntifire: false, praying: false },
        50,
        [["You're horribly burnt by the dragon fire!"], ['You manage to resist some of the dragon fire!']],
    ],
    [
        'under Protect from Magic',
        { equipment: {}, drinkAntifire: false, praying: true },
        10,
        [['Your prayers resist some of the dragon fire!']],
    ],
    [
        'behind an anti-dragon shield',
        { equipment: { off_hand: ANTI_DRAGON_SHIELD }, drinkAntifire: false, praying: false },
        5,
        [['Your shield absorbs most of the dragon fire!']],
    ],
    [
        'behind a shield, on antifire',
        { equipment: { off_hand: ANTI_DRAGON_SHIELD }, drinkAntifire: true, praying: false },
        0,
        [['Your shield absorbs most of the dragon fire!', "Your potion protects you from the heat of the dragon's breath!"]],
    ],
])('a green dragon breathing on a player %s', (_name, setup, maxHit, lines) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let breath: { seen: Observation[]; damage: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 121 });
        scene.placePlayer({
            at: PLAYER,
            skills: { defence: 99, hitpoints: 99, prayer: 99 },
            equipment: setup.equipment,
            inventory: setup.drinkAntifire ? [ANTIFIRE_4] : [],
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:green_dragon', DRAGON_TILE);
        ({ player, time } = await scene.begin());
        if (setup.drinkAntifire) {
            await player.click('item:0', 'Drink');
        }
        if (setup.praying) {
            activatePrayer(scene.world.findPlayer(scene.username)!, prayerByKey('protect_from_magic')!);
        }
        breath = await firstBreath(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breathes fire with its own animation', async () => {
        expect((await player.animation(BREATH)).exists).toBe(true);
    });

    it(`burns for no more than ${maxHit}`, () => {
        expect(breath.damage).toBeLessThanOrEqual(maxHit);
    });

    it('says how the fire was taken', () => {
        expect(lines).toContainEqual(messages(breath.seen).filter(line => /dragon fire|dragon's breath/.test(line)));
    });
});

/**
 * Elvarg keeps her distance and breathes from it, as 2004scape's Elvarg does: the first breath reaches a player
 * standing six tiles off, as a fire blast that lands with its flight, hot enough to burn through no protection.
 */
describe('Elvarg breathing from afar', () => {
    // Her south-west tile in the player's row, open ground between: that is where she looks from
    const ELVARG_TILE = { x: 3228, y: 3218 };
    let scene: Scene;
    let distance: number;
    let ticksToLand: number;
    let heard: unknown[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 122 });
        scene.placePlayer({ at: PLAYER, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const { time } = await scene.begin();
        // Spawned once the scene is watching: she hunts and breathes in the same tick she finds the player, as
        // 2004Scape's NPCs act on a hunt's target in that turn
        await scene.world.spawnNpc('rs:elvarg', new Position(ELVARG_TILE.x, ELVARG_TILE.y, 0), 'WEST', 0, null, { respawn: false });
        const until = await time.until({ observation: 'npc.animation', where: { animation: BREATH }, maxTicks: 40 });
        const breath = until.observations.find(observation => observation.type === 'npc.animation' && observation.animation === BREATH)!;
        expect(breath).toBeDefined();
        heard = until.observations
            .filter(({ type, tick }) => type === 'message.PlaySound' && tick === breath.tick)
            .map(each => each.soundId);
        // Her footprint spans the player's row, so the distance is along x alone
        distance = scene.truth().npcs.find(npc => npc.key === 'rs:elvarg')!.position.x - PLAYER.x;
        const landed = await time.until({ observation: 'self.hit', maxTicks: 8 });
        const hit = landed.observations.find(observation => observation.type === 'self.hit')!;
        expect(hit).toBeDefined();
        ticksToLand = Number(hit.tick) - Number(breath.tick);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breathes without closing in', () => {
        expect(distance).toBeGreaterThan(1);
    });

    it('is heard as the blast lands, and not as it leaves', () => {
        expect(heard).toContain(156);
        expect(heard).not.toContain(162);
    });

    it('burns the player as the blast lands, the flight after the breath', () => {
        // 2004scape's elvarg_dragon_fire_ap queues the damage for floor((51 - 5 + 10 × distance) / 30) ticks
        expect(ticksToLand).toBe(Math.floor((51 - 5 + 10 * distance) / 30));
    });
});

/** On two films of 2006, some ninety of her attacks on a player beside her, her fire is the flame every time (staysUpClose). */
describe('Elvarg beside a player', () => {
    const BOLT_BURSTS = 131;
    /** Of a breath beside one, and of a bolt that comes in. */
    const [FLAME_SOUND, BOLT_SOUND] = [585, 156];
    const seen: Observation[] = [];

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 123 });
        try {
            scene.placePlayer({ at: PLAYER, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
            const { time } = await scene.begin();
            await scene.world.spawnNpc('rs:elvarg', new Position(DRAGON_TILE.x, DRAGON_TILE.y, 0), 'WEST', 0, null, { respawn: false });
            for (let tick = 0; tick < 160; tick++) {
                scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 99);
                seen.push(...(await time.advance(1)).observations);
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('breathes the flame at them and never the bolt, from her first attack on', () => {
        const breaths = seen.filter(({ type, animation }) => type === 'npc.animation' && animation === BREATH);
        const bites = seen.filter(({ type, animation }) => type === 'npc.animation' && (animation === 80 || animation === 91));
        expect(breaths.length).toBeGreaterThan(2);
        expect(breaths.length + bites.length).toBeGreaterThan(30);
        expect(seen.filter(({ type, id }) => type === 'self.graphic' && id === BOLT_BURSTS)).toEqual([]);
        const heard = (sound: number) => seen.filter(({ type, soundId }) => type === 'message.PlaySound' && soundId === sound).length;
        expect([heard(FLAME_SOUND), heard(BOLT_SOUND)]).toEqual([breaths.length, 0]);
    });
});
