import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How soon a ladder is climbed, counted in ticks of the client's own view. 2004Scape's engine uses scenery no sooner
 * than the tick after the player's last step; a ladder's script then waits the arrive delay (p_arrivedelay, another
 * tick when the player has just walked up), plays the climb and waits a tick (`p_delay(0)`), then moves the player. Measured on the south-west tower ladder in Camelot (1747, at 2747,3493),
 * against a door at hand that the game opens the tick the click is handled.
 */
describe('how soon a ladder is climbed', () => {
    const LADDER = { id: 1747, x: 2747, y: 3493 };
    // East of the ladder, where the way across the room comes to it
    const BESIDE = { x: 2748, y: 3493 };
    const CLIMB_UP = 828;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    type Climb = { ticksToClimb: number; ticksShownBeside: number; animated: boolean };
    let ticksToOpenDoorAtHand = -1;
    let fromBeside: Climb;
    let walkedUp: Climb;

    const teleport = async (x: number, y: number, level = 0): Promise<void> => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(x, y, level));
        await time.advance(3);
    };

    /**
     * Clicks the ladder and counts the ticks until the client shows the player on the floor above, how many of them
     * it showed the player standing beside the ladder, and whether it played the climb.
     */
    const climb = async (): Promise<Climb> => {
        const ladder = (await player.look(8)).entities.find(
            e => e.type === 'object' && e.id === LADDER.id && e.at.x === LADDER.x && e.at.y === LADDER.y,
        );
        if (!ladder) {
            throw new Error('No ladder in view.');
        }
        await player.click(ladder.ref, 'Climb-up');
        let ticksShownBeside = 0;
        let animated = false;
        for (let tick = 1; tick <= 20; tick++) {
            const { observations } = await time.advance(1);
            animated ||= observations.some(o => o.type === 'self.animation' && (o as { id?: number }).id === CLIMB_UP);
            const { self } = await player.look(0);
            if (self.level !== 0) {
                return { ticksToClimb: tick, ticksShownBeside, animated };
            }
            if (self.position.x === BESIDE.x && self.position.y === BESIDE.y) {
                ticksShownBeside++;
            }
        }
        return { ticksToClimb: -1, ticksShownBeside, animated };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 36 });
        // In the doorway of the tower room's door, which closes the north edge of its tile
        scene.placePlayer({ at: { x: 2750, y: 3495 } });
        ({ player, time } = await scene.begin());

        const door = (await player.look(4)).entities.find(e => e.type === 'object' && e.id === 1533 && e.at.x === 2750 && e.at.y === 3495);
        await player.click(door!.ref, 'Open');
        for (let tick = 1; tick <= 10 && ticksToOpenDoorAtHand === -1; tick++) {
            await time.advance(1);
            const stillShut = (await player.look(4)).entities.some(
                e => e.type === 'object' && e.id === 1533 && e.at.x === 2750 && e.at.y === 3495,
            );
            if (!stillShut) {
                ticksToOpenDoorAtHand = tick;
            }
        }

        await teleport(BESIDE.x, BESIDE.y);
        fromBeside = await climb();

        // Two tiles east of the ladder, across the room
        await teleport(2750, 3493);
        walkedUp = await climb();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a player already beside it up a tick after a door at hand would open, the tick the climb plays', () => {
        expect(ticksToOpenDoorAtHand).toBeGreaterThan(0);
        expect(fromBeside.ticksToClimb).toBe(ticksToOpenDoorAtHand + 1);
        expect(fromBeside.animated).toBe(true);
    });

    it('shows a player who walked up beside it there for three ticks: the step, the arrive delay, then the climb', () => {
        expect(walkedUp.ticksShownBeside).toBe(3);
        expect(walkedUp.animated).toBe(true);
    });
});
