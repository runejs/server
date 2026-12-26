import { dialogue } from '@engine/world/actor/dialogue';
import { setSpecialEnergy, specialEnergyOf } from '@plugins/combat/core/specials';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What goes on while a player stands at their open bank or in a talk: prayer drains, and hitpoints, a drained skill and special energy come back,
 * as recorded in OSRS (engine/world/actor/player/timer.ts), and the bank or the talk stays open.
 */
describe('what goes on behind a window', () => {
    const BY_THE_BOOTHS = { x: 2946, y: 3371 };
    /** A minute and a little: once round for hitpoints and skills, twice for special energy. */
    const TICKS = 105;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const now = () => ({
        hitpoints: me().skills.hitpoints.level,
        attack: me().skills.attack.level,
        special: specialEnergyOf(me()),
    });
    const spent = (): void => {
        me().skills.setLevel('hitpoints', 50);
        me().skills.setLevel('attack', 40);
        me().skills.setLevel('prayer', 99);
        setSpecialEnergy(me(), 0);
        activatePrayer(me(), prayerByKey('protect_from_melee')!);
    };
    const comesBack = async (): Promise<void> => {
        spent();
        await time.advance(TICKS);
        expect(now()).toEqual({ hitpoints: 51, attack: 41, special: 200 });
        // A point every five ticks and a little without a bonus
        expect(me().skills.prayer.level).toBeLessThan(99 - 15);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 15 });
        scene.placePlayer({ at: BY_THE_BOOTHS, skills: { hitpoints: 99, attack: 60, prayer: 99 } });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('has all of it at an open bank', async () => {
        const booth = (await player.look(12)).entities.find(
            ({ name, options }) => name === 'Bank booth' && options.includes('Use-quickly'),
        )!;
        await player.click(booth.ref, 'Use-quickly');
        for (let tick = 0; tick < 12 && !me().interfaceState.hasModalOpen(); tick++) {
            await time.advance(1);
        }
        const { screen } = (await player.look(0)).interfaces;
        expect(screen).not.toBeNull();
        await comesBack();
        expect((await player.look(0)).interfaces.screen).toBe(screen);
        me().interfaceState.closeAllSlots();
    }, 120_000);

    it('has all of it in a talk', async () => {
        void dialogue([me()], [text => 'A long story.', text => 'And its end.']);
        await time.advance(2);
        expect(me().interfaceState.widgetOpen('chatbox')).toBe(true);
        await comesBack();
        expect(me().interfaceState.widgetOpen('chatbox')).toBe(true);
    }, 120_000);
});
