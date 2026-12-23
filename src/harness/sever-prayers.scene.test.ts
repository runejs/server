import { isPraying } from '@plugins/combat/prayer/prayers';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Sever, the dragon scimitar's special, on a praying player in the Wilderness: their Protect from Melee goes out as the blow lands, a click
 * on it is refused while the injury lasts, and taken once it is over.
 */
const FIRST = { x: 3090, y: 3530 };
const SECOND = { x: 3091, y: 3530 };
const DRAGON_SCIMITAR = 4587;
const SCIMITAR_TAB = 81;
const SPECIAL_BUTTON = 10;
const PRAYER_TAB = 5;
const PROTECT_FROM_MELEE = 'protect_from_melee';
const BROKEN = "You've been injured and can't use protection prayers!";
const REFUSED = "You've been injured and can't use that prayer!";

describe('a praying player struck by Sever', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    const other = () => scene.world.findPlayer(scene.secondUsername)!;
    const praying = () => isPraying(other(), PROTECT_FROM_MELEE);
    const told = async (line: string) => (await second.look(0)).chat.filter(({ text }) => text === line).length;
    const pray = async () => {
        const { prayerByKey, PRAYER_WIDGET } = await import('@plugins/combat/prayer/prayers');
        await second.click(`widget:${(PRAYER_WIDGET << 16) | prayerByKey(PROTECT_FROM_MELEE)!.button}`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        scene.placePlayer({
            at: FIRST,
            skills: { attack: 99, strength: 1, hitpoints: 99, prayer: 70 },
            equipment: { main_hand: DRAGON_SCIMITAR },
            settings: { autoRetaliateEnabled: false },
        });
        scene.placeSecondPlayer({
            at: SECOND,
            // Of a like combat level, as the Wilderness asks
            skills: { prayer: 70, strength: 99, defence: 1, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        await second.openTab(PRAYER_TAB);
        await time.advanceAll(1);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('loses the protection, is refused it, and has it back after eight ticks', async () => {
        await pray();
        await time.advanceAll(2);
        expect(praying()).toBe(true);

        await player.openTab(0);
        await time.advanceAll(1);
        await player.click(`widget:${(SCIMITAR_TAB << 16) | SPECIAL_BUTTON}`);
        const target = (await player.look(4)).entities.find(
            ({ type, name }) => type === 'player' && name?.toLowerCase() === scene.secondUsername,
        )!;
        await player.click(target.ref, 'Attack');
        for (let tick = 0; tick < 8 && praying(); tick++) {
            await time.advanceAll(1);
        }
        expect(praying()).toBe(false);
        const brokenAt = scene.world.currentTick;
        await time.advanceAll(1);
        expect(await told(BROKEN)).toBe(1);

        await pray();
        await time.advanceAll(2);
        expect(praying()).toBe(false);
        expect(await told(REFUSED)).toBe(1);

        while (scene.world.currentTick < brokenAt + 8) {
            await time.advanceAll(1);
        }
        await pray();
        await time.advanceAll(2);
        expect(praying()).toBe(true);
    }, 120_000);
});
