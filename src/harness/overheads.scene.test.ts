import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The overhead prayers with effects, between two players in the Wilderness: Smite takes prayer points from the
 * struck player, and Retribution strikes the killer as the prayer's owner dies.
 */
const PRAYER_TAB = 5;
const PRAYER_WIDGET = 271;
const RETRIBUTION = 15;
const SMITE = 17;
const RUNE_SCIMITAR = 1333;
const DEATH = 836;
const FIRST = { x: 3090, y: 3530 };
const SECOND = { x: 3092, y: 3530 };

const named = (name: string) => (entity: { type: string; name: string | null }) =>
    entity.type === 'player' && entity.name?.toLowerCase() === name;

const pray = async (player: PlayerChannel, time: Lockstep, button: number): Promise<void> => {
    await player.openTab(PRAYER_TAB);
    await time.advance(1);
    await player.click(`widget:${(PRAYER_WIDGET << 16) | button}`);
    await time.advance(1);
};

describe('Smite on another player', () => {
    const SEED = 49;
    const PRAYER_POINTS = 52;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        // Both sides carry the same levels: the level difference must fit the wilderness level for the fight to start
        scene.placePlayer({
            at: FIRST,
            skills: { attack: 60, strength: 60, hitpoints: 99, prayer: 52 },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        scene.placeSecondPlayer({
            at: SECOND,
            skills: { attack: 60, strength: 60, hitpoints: 99, prayer: 52 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('drains the struck player prayer points as the hits land', async () => {
        await pray(player, time, SMITE);
        expect(scene.truth().player.prayers).toContain('smite');
        const other = (await player.look(3)).entities.find(named(scene.secondUsername))!;
        await player.click(other.ref, 'Attack');
        await time.advance(2);
        expect(scene.truth().player.combat.target).toBe(scene.secondUsername);
        for (let i = 0; i < 30 && scene.truthOf(scene.secondUsername).player.skills.prayer.level === PRAYER_POINTS; i++) {
            await time.advance(4);
        }
        expect(scene.truthOf(scene.secondUsername).player.skills.prayer.level).toBeLessThan(PRAYER_POINTS);
    });
});

describe('Retribution as a player dies', () => {
    const SEED = 50;

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: FIRST,
            skills: { attack: 60, strength: 60, hitpoints: 40, prayer: 46 },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        scene.placeSecondPlayer({
            at: SECOND,
            skills: { attack: 60, strength: 60, hitpoints: 40, prayer: 46 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('strikes the killer, who was never struck otherwise', async () => {
        await pray(second, time, RETRIBUTION);
        expect(scene.truthOf(scene.secondUsername).player.prayers).toContain('retribution');
        const other = (await player.look(3)).entities.find(named(scene.secondUsername))!;
        await player.click(other.ref, 'Attack');

        let struck = false;
        let died = false;
        for (let i = 0; i < 40 && !died; i++) {
            const both = await time.advanceAll(5);
            struck = struck || both[0].some(observation => observation.type === 'self.hit');
            died = both[1].some(observation => observation.type === 'self.animation' && observation.id === DEATH);
        }
        expect(died).toBe(true);
        expect(struck).toBe(true);
    });
});
