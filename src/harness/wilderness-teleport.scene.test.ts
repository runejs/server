import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Teleport spells in the Wilderness, as 2004scape's teleport.rs2 has them: refused past level 20 in the game's
 * words, before any runes go, and cast as anywhere else at level 20 itself.
 */
const SPELLBOOK = 192;
const VARROCK_TELEPORT = 12;
const RUNES = [
    { itemId: 563, amount: 5 }, // law
    { itemId: 556, amount: 15 }, // air
    { itemId: 554, amount: 5 }, // fire
];
// Wilderness level 21 and level 20 (a level every eight tiles north of 3520)
const LEVEL_21 = { x: 3100, y: 3680 };
const LEVEL_20 = { x: 3100, y: 3679 };

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe.each([
    ['past level 20', LEVEL_21, false],
    ['at level 20', LEVEL_20, true],
])('a teleport spell %s of the Wilderness', (_where, at, teleports) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let seen: Observation[];
    let lawLeft: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 141 });
        scene.placePlayer({ at, skills: { magic: 25 }, inventory: RUNES });
        ({ player, time } = await scene.begin());
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        seen = (await time.advance(6)).observations;
        lawLeft = scene.world.findPlayer(scene.username)!.inventory.amount(563);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    if (teleports) {
        it('teleports the player, for the runes', () => {
            expect(scene.truth().player.position.y).toBeLessThan(3520);
            expect(lawLeft).toBe(4);
        });
    } else {
        it('is refused in the game words, and costs nothing', () => {
            expect(messages(seen)).toEqual(
                expect.arrayContaining([
                    'A mysterious force blocks your teleport spell!',
                    "You can't use this teleport after level 20 wilderness.",
                ]),
            );
            expect(scene.truth().player.position).toEqual({ ...at, level: 0 });
            expect(lawLeft).toBe(5);
        });
    }
});
