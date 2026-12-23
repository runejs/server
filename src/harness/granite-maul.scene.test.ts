import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Quick Smash, the granite maul's special: armed soon after a swing it strikes at once, "even if they just attacked" (the
 * RuneScape wiki, 1 January 2007), and the next swing comes a whole swing after it.
 */
describe('Quick Smash', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const GRANITE_MAUL = 4153;
    const TAB = 76;
    const SPECIAL_BUTTON = 8;
    const SWING = 1665;
    const SMASH = 1667;
    const SPEED = 7;
    const ENERGY_VARP = 300;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const blows: { tick: number; animation: number }[] = [];
    let energy: number;

    const note = (observations: Observation[]): void => {
        for (const { type, id, tick } of observations) {
            if (type === 'self.animation' && [SWING, SMASH].includes(Number(id))) {
                blows.push({ tick: Number(tick), animation: Number(id) });
            }
        }
    };
    const smashAfterSwing = async (): Promise<void> => {
        const already = blows.length;
        for (let tick = 0; tick < 2 * SPEED && blows.length === already; tick++) {
            note((await time.advance(1)).observations);
        }
        note((await time.advance(1)).observations);
        await player.click(`widget:${(TAB << 16) | SPECIAL_BUTTON}`);
        note((await time.advance(SPEED + 2)).observations);
        energy = (await player.varp(ENERGY_VARP)).value;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 57 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 50, strength: 50, hitpoints: 99 },
            equipment: { main_hand: GRANITE_MAUL },
        });
        scene.removeNpcsInView(PLAYER);
        const npc = (await scene.spawnNpc('rs:goblin', { x: PLAYER.x + 1, y: PLAYER.y }, 'WEST', { respawn: false })) as Npc;
        ({ player, time } = await scene.begin());
        npc.skills.setLevel('hitpoints', 5000);
        await player.openTab(0);
        await time.advance(1);
        const goblin = (await player.look(3)).entities.find(({ type, name }) => type === 'npc' && name === 'Goblin')!;
        await player.click(goblin.ref, 'Attack');
        await smashAfterSwing();
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('strikes between two swings, for half the bar', () => {
        const [swing, smash] = blows;
        expect([swing.animation, smash.animation]).toEqual([SWING, SMASH]);
        // Clicked after the first tick, sent by the client in the second, made in the third
        expect(smash.tick - swing.tick).toBe(3);
        expect(energy).toBe(500);
    });

    it('is followed by the next swing a whole swing later', () => {
        const [, smash, next] = blows;
        expect(next).toEqual({ tick: smash.tick + SPEED, animation: SWING });
    });
});
