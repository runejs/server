import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Eating through the client, with 2004scape's lines and timing. Foods once uneatable (cooked meat, whose heal sat on a
 * second key; herring, whose heal sat on the raw fish; monkfish and the banana, not configured) heal by their own
 * amounts; each says "You eat the <name>." and, when it healed, "It heals some health.", or the food's own lines.
 * The next bite of ordinary food waits three ticks, a half pie's one; the ugthanki kebab is enjoyed aloud.
 */
const INVENTORY_TAB = 3;
const BITE_TICKS = 3;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

const begin = async (seed: number, inventory: number[], hurtTo: number) => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 60 }, inventory });
    const { player, time } = await scene.begin();
    const self = scene.world.findPlayer(scene.username)!;
    self.skills.setLevel('hitpoints', hurtTo);
    await player.openTab(INVENTORY_TAB);
    await time.advance(2);
    return { scene, player, time, self };
};

describe('foods once uneatable, eaten hurt', () => {
    const FOODS = [
        { name: 'cooked meat', id: 2142, heals: 3, lines: ['You eat the cooked meat.', 'It heals some health.'] },
        { name: 'a herring', id: 347, heals: 5, lines: ['You eat the herring.', 'It heals some health.'] },
        { name: 'a monkfish', id: 7946, heals: 16, lines: ['You eat the monkfish.', 'It heals some health.'] },
        { name: 'a cabbage', id: 1965, heals: 1, lines: ['You eat the cabbage. Yuck!', 'It heals some health anyway.'] },
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let self: Awaited<ReturnType<typeof begin>>['self'];

    beforeAll(async () => {
        ({ scene, player, time, self } = await begin(
            41,
            FOODS.map(food => food.id),
            10,
        ));
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(FOODS.map((food, slot) => ({ ...food, slot })))(
        'eats $name: it heals $heals, in the game words',
        async ({ id, heals, lines, slot }) => {
            const before = self.skills.hitpoints.level;
            await player.click(`item:${slot}`, 'Eat');
            const seen = messages((await time.advance(BITE_TICKS)).observations);
            expect(self.skills.hitpoints.level).toBe(before + heals);
            expect(self.inventory.items[slot]?.itemId).not.toBe(id);
            expect(seen).toEqual(lines);
        },
    );
});

describe('eating at full health, and how soon the next bite comes', () => {
    const BANANA = 1963;
    const CABBAGE = 1965;
    const MEAT_PIE = 2327;
    const HALF_MEAT_PIE = 2331;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let self: Awaited<ReturnType<typeof begin>>['self'];

    beforeAll(async () => {
        ({ scene, player, time, self } = await begin(42, [BANANA, CABBAGE, CABBAGE, MEAT_PIE], 60));
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('says only the first line when nothing was healed', async () => {
        await player.click('item:0', 'Eat');
        // A line reaches the client the tick after the bite
        expect(messages((await time.advance(2)).observations)).toEqual(['You eat the banana.']);
    });

    // A click is handled the tick after it is made, and the client shows a bitten item the tick after the bite, so
    // the soonest a player can take the next bite is two ticks after the last
    it('will not take the next bite of ordinary food until three ticks have passed', async () => {
        await time.advance(BITE_TICKS);
        await player.click('item:1', 'Eat');
        await time.advance(2);
        expect(self.inventory.items[1]).toBeNull();
        await player.click('item:2', 'Eat');
        await time.advance(1);
        expect(self.inventory.items[2]?.itemId).toBe(CABBAGE);
        await player.click('item:2', 'Eat');
        await time.advance(1);
        expect(self.inventory.items[2]).toBeNull();
    });

    it('takes the second half of a meat pie two ticks after the first, sooner than ordinary food', async () => {
        await time.advance(BITE_TICKS);
        await player.click('item:3', 'Eat');
        const seen = (await time.advance(2)).observations;
        expect(self.inventory.items[3]?.itemId).toBe(HALF_MEAT_PIE);
        await player.click('item:3', 'Eat');
        seen.push(...(await time.advance(2)).observations);
        expect(self.inventory.items[3]?.itemId).not.toBe(HALF_MEAT_PIE);
        expect(messages(seen)).toEqual(['You eat half the meat pie.', 'You eat the remaining meat pie.']);
    });
});

describe('an ugthanki kebab', () => {
    const UGTHANKI_KEBAB = 1885;
    let scene: Scene;
    let player: PlayerChannel;
    let seen: string[];

    beforeAll(async () => {
        let time: Lockstep;
        ({ scene, player, time } = await begin(43, [UGTHANKI_KEBAB], 10));
        await player.click('item:0', 'Eat');
        seen = messages((await time.advance(2)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('heals with the usual lines, and is enjoyed aloud', async () => {
        expect(seen).toEqual(['You eat the ugthanki kebab.', 'It heals some health.']);
        const said = (await player.look(1)).chat.find(line => line.text === 'Yum!');
        expect(said?.name?.toLowerCase()).toContain('harness');
    });
});
