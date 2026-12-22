import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The home teleport as ten complete recorded casts have it, all alike to the tick, two that a walk broke and one that
 * another teleport replaced (plans/server/review/combat-hits.md HT-4, HT-5).
 */
const START = { x: 3240, y: 3400 };
const BUTTON = (id: number) => `widget:${(192 << 16) | id}`;
const HOME = 591;
const VARROCK = 12;

describe('the home teleport', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const isHome = () => me().position.y < 3230;

    /** What shows on each tick from the click's on, and the tick each move away came on. */
    const watch = async (ticks: number, during: (tick: number) => Promise<unknown> = async () => undefined) => {
        const shown: [number, string, number][] = [];
        let leftAt = -1;
        for (let tick = 0; tick < ticks; tick++) {
            await during(tick);
            const from = me().position.copy();
            const { observations } = await time.advance(1);
            for (const o of observations as Observation[]) {
                if (o.type === 'self.animation') shown.push([tick, 'animation', Number(o.id)]);
                if (o.type === 'self.graphic') shown.push([tick, 'graphic', Number(o.id)]);
                if (o.type === 'message.PlaySoundAtPosition') shown.push([tick, 'sound', Number(o.soundId)]);
            }
            if (leftAt < 0 && Math.abs(me().position.y - from.y) > 20) leftAt = tick;
        }
        return { shown, leftAt };
    };

    beforeEach(async () => {
        scene = await Scene.create({ seed: 751 });
        scene.placePlayer({
            at: START,
            skills: { magic: 50 },
            inventory: [
                { itemId: gameId('rs:law_rune'), amount: 1 },
                { itemId: gameId('rs:air_rune'), amount: 3 },
                { itemId: gameId('rs:fire_rune'), amount: 1 },
            ],
        });
        scene.removeNpcsInView(START);
        ({ player, time } = await scene.begin());
        await player.openTab(6);
        await time.advance(2);
        await player.click(BUTTON(HOME));
    }, 240_000);

    afterEach(async () => {
        await scene.destroy();
    });

    /** What shows, counted from the tick the click is handled in, in which the player's animation and graphic are cleared. */
    const fromClick = ({ shown, leftAt }: Awaited<ReturnType<typeof watch>>) => {
        const [click] = shown[0];
        return { shown: shown.map(([tick, kind, id]) => `+${tick - click} ${kind} ${id}`).sort(), leftAt: leftAt - click };
    };
    const CLEARED = (at: number) => [`+${at} animation -1`, `+${at} graphic -1`];
    const DRAWS = ['+1 animation 4847', '+1 graphic 800', '+1 sound 193'];
    const SITS = ['+7 animation 4850', '+7 sound 196'];

    it('goes through its stages on the recorded ticks', async () => {
        const { shown, leftAt } = fromClick(await watch(28));
        expect(shown).toEqual(
            [
                ...CLEARED(0),
                ...DRAWS,
                ...SITS,
                ...['+13 animation 4853', '+13 graphic 802', '+13 sound 194'],
                ...['+17 animation 4855', '+17 graphic 803', '+17 sound 195'],
                ...['+21 animation 4857', '+21 graphic 804'],
                ...CLEARED(24),
            ].sort(),
        );
        expect(leftAt).toBe(24);
        expect(isHome()).toBe(true);
    });

    it('stops at a walk, its circle gone', async () => {
        const { shown } = fromClick(
            await watch(28, async tick => {
                if (tick === 4) await player.walkTo(START.x + 3, START.y);
            }),
        );
        expect(shown).toEqual([...CLEARED(0), ...DRAWS, ...CLEARED(4)].sort());
        expect(isHome()).toBe(false);
    });

    it('gives way to another teleport, whose cast goes on', async () => {
        const { shown, leftAt } = fromClick(
            await watch(30, async tick => {
                if (tick === 5) await player.click(BUTTON(VARROCK));
            }),
        );
        expect(shown).toEqual([...CLEARED(0), ...DRAWS, '+5 animation 714', '+5 graphic 111', '+8 animation -1'].sort());
        expect(leftAt).toBe(8);
        expect(me().position.y).toBeGreaterThan(3400);
        expect(isHome()).toBe(false);
    });
});
