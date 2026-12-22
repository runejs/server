import { DelayType } from '@engine/world/actor/delay-manager';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A walk clicked in the client while something holds the player: a script's delay, a stun or a freeze, each of the same
 * length. None lets a step be taken, nor remembers the click; a stun and a freeze take one clicked in the tick they end in, and a
 * script's delay refuses that one too, as Lost City 377's engine takes input before it lifts a delay.
 */
describe('a walk clicked while held', () => {
    const FROM = { x: 3246, y: 3284 };
    const TICKS = 6;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let me: Player;

    const holds: [string, () => void][] = [
        ["a script's delay", () => void me.delayManager.applyDelay(TICKS)],
        ['a stun', () => void me.delayManager.applyDelay(TICKS, DelayType.STUN)],
        ['a freeze', () => me.freeze(TICKS)],
    ];
    const there = () => [me.position.x, me.position.y];
    const back = async () => {
        me.teleport(new Position(FROM.x, FROM.y, 0));
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        scene.placePlayer({ at: FROM, settings: { runEnabled: false } });
        // Nobody to stand where the player clicks
        scene.removeNpcsInView(FROM);
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([0, 1, 2])('is refused, and forgotten (hold %i)', async index => {
        await back();
        holds[index][1]();
        await player.clickTile(FROM.x + 2, FROM.y);
        await time.advance(TICKS + 4);
        expect(me.delayManager.isDelayed() || me.isFrozen()).toBe(false);
        expect(there()).toEqual([FROM.x, FROM.y]);

        await player.clickTile(FROM.x + 2, FROM.y);
        await time.advance(4);
        expect(there()).toEqual([FROM.x + 2, FROM.y]);
    });

    it("takes one clicked in its last tick, but for a script's delay, a tick longer", async () => {
        const firstSteps: number[] = [];
        for (const [, hold] of holds) {
            await back();
            hold();
            let ticks = 0;
            while (there()[0] === FROM.x && ticks < TICKS * 3) {
                await player.clickTile(FROM.x + 2, FROM.y);
                await time.advance(1);
                ticks++;
            }
            firstSteps.push(ticks);
        }
        const [delayed, stunned, frozen] = firstSteps;
        expect(stunned).toBeGreaterThanOrEqual(TICKS);
        expect({ frozen, delayed }).toEqual({ frozen: stunned, delayed: stunned + 1 });
    });
});
