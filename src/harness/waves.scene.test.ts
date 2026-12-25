import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * The wave spells, through a staff of fire set to autocast Fire Wave from the staff's spell list, where the
 * waves follow the blasts: the cast plays its own animation, graphic and sound, and takes air and blood runes
 * with the staff supplying the fire.
 */
describe('a staff of fire set to autocast Fire Wave', () => {
    const SEED = 54;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3222, y: 3222 };
    const STAFF_OF_FIRE = 1387;
    const STAFF_TAB = 90;
    const SPELL_STYLE_BUTTON = 5;
    const SPELL_LIST = 319;
    const FIRE_WAVE_IN_LIST = 15;
    const COMBAT_TAB = 0;
    // human_castwave_staff
    const WAVE_ANIMATION = 1167;
    const FIRE_WAVE_CAST_GRAPHIC = 155;
    const FIRE_WAVE_SOUNDS = [162, 163, 227];
    const AIR_RUNE = 556;
    const BLOOD_RUNE = 565;
    const RUNES = 20;
    const GOBLIN_DEATH = 313;

    let scene: Scene;
    let player: PlayerChannel;
    let fight: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 75, hitpoints: 50 },
            equipment: { main_hand: STAFF_OF_FIRE },
            inventory: [
                { itemId: AIR_RUNE, amount: RUNES },
                { itemId: BLOOD_RUNE, amount: RUNES },
            ],
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        const { time } = begun;

        await player.openTab(COMBAT_TAB);
        await time.advance(1);
        await player.click(`widget:${(STAFF_TAB << 16) | SPELL_STYLE_BUTTON}`);
        await time.advance(2);
        await player.click(`widget:${(SPELL_LIST << 16) | FIRE_WAVE_IN_LIST}`);
        await time.advance(2);

        const goblin = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblin!.ref, 'Attack');
        fight = (await time.advance(12)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('casts Fire Wave with the wave animation, its graphic and its sound', () => {
        expect(fight.some(observation => observation.type === 'self.animation' && observation.id === WAVE_ANIMATION)).toBe(true);
        expect(fight.some(observation => observation.type === 'self.graphic' && observation.id === FIRE_WAVE_CAST_GRAPHIC)).toBe(true);
        expect(
            fight.some(observation => observation.type === 'message.PlaySound' && FIRE_WAVE_SOUNDS.includes(Number(observation.soundId))),
        ).toBe(true);
    });

    it('takes five air and a blood rune a cast, the staff supplying the fire, and a goblin dies to one that lands', async () => {
        const casts = fight.filter(observation => observation.type === 'self.animation' && observation.id === WAVE_ANIMATION).length;
        expect(casts).toBeGreaterThanOrEqual(1);
        const landed = fight.some(observation => observation.type === 'npc.hit');
        expect(landed || casts >= 2).toBe(true);
        if (landed) {
            expect(fight.some(observation => observation.type === 'npc.animation' && observation.animation === GOBLIN_DEATH)).toBe(true);
        }
        const inventory = (await player.look(0)).inventory;
        expect(inventory.find(item => item.id === AIR_RUNE)?.amount).toBe(RUNES - 5 * casts);
        expect(inventory.find(item => item.id === BLOOD_RUNE)?.amount).toBe(RUNES - casts);
    });
});
