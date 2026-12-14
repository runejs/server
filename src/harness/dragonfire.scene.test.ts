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
 * Waits for the dragon's first breath and returns what was seen up to and including the tick it landed.
 */
const firstBreath = async (time: Lockstep): Promise<{ seen: Observation[]; damage: number }> => {
    const until = await time.until({ observation: 'npc.animation', where: { animation: BREATH }, maxTicks: 120 });
    const breath = until.observations.find(observation => observation.type === 'npc.animation' && observation.animation === BREATH);
    expect(breath).toBeDefined();
    const hit = until.observations.find(observation => observation.type === 'self.hit' && observation.tick === breath!.tick);
    expect(hit).toBeDefined();
    return { seen: until.observations.filter(observation => observation.tick === breath!.tick), damage: Number(hit!.damage) };
};

describe.each([
    [
        'unprotected',
        { equipment: {}, drinkAntifire: false },
        50,
        ["You're horribly burnt by the dragon fire!", 'You manage to resist some of the dragon fire!'],
    ],
    [
        'behind an anti-dragon shield',
        { equipment: { off_hand: ANTI_DRAGON_SHIELD }, drinkAntifire: false },
        5,
        ['Your shield absorbs most of the dragon fire!'],
    ],
    [
        'behind a shield, on antifire',
        { equipment: { off_hand: ANTI_DRAGON_SHIELD }, drinkAntifire: true },
        0,
        ['Your shield absorbs most of the dragon fire!'],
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
            skills: { defence: 99, hitpoints: 99 },
            equipment: setup.equipment,
            inventory: setup.drinkAntifire ? [ANTIFIRE_4] : [],
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:green_dragon', DRAGON_TILE);
        ({ player, time } = await scene.begin());
        if (setup.drinkAntifire) {
            await player.click('item:0', 'Drink');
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
        expect(messages(breath.seen).some(line => lines.includes(line))).toBe(true);
    });
});
