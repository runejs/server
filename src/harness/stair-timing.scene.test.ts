import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How soon a staircase takes the player up, counted in ticks of the client's own view. 2004Scape's engine uses
 * scenery no sooner than the tick after the player's last step (Player.tryInteract's allowOpScenery), and a
 * staircase moves the player the tick its script runs. Camelot's staircase (1725) and Lumbridge castle's (1738) have
 * no arrive delay of their own, so a player who walked up is shown at the foot one tick; Keep Le Faye's (1722) waits
 * the arrive delay as well (p_arrivedelay), so two.
 */
describe('how soon a staircase is climbed', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    type Climb = { ticksToClimb: number; ticksShownAtFoot: number };
    const results: Record<string, Climb> = {};
    let ticksToOpenDoorAtHand = -1;
    let ticksShownInDoorwayBeforeItOpened = -1;

    const teleport = async (x: number, y: number, level = 0): Promise<void> => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(x, y, level));
        await time.advance(3);
    };

    /**
     * Clicks the staircase and counts the ticks until the client shows the player on the floor above, and how
     * many of them it showed the player standing at the foot.
     */
    const climb = async (id: number, at: { x: number; y: number }, foot: { x: number; y: number }): Promise<Climb> => {
        const stairs = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!stairs) {
            throw new Error(`No staircase ${id} at ${at.x},${at.y} in view.`);
        }
        await player.click(stairs.ref, 'Climb-up');
        let ticksShownAtFoot = 0;
        for (let tick = 1; tick <= 20; tick++) {
            await time.advance(1);
            const { self } = await player.look(0);
            if (self.level !== 0) {
                return { ticksToClimb: tick, ticksShownAtFoot };
            }
            if (self.position.x === foot.x && self.position.y === foot.y) {
                ticksShownAtFoot++;
            }
        }
        return { ticksToClimb: -1, ticksShownAtFoot };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 34 });
        scene.placePlayer({ at: { x: 2750, y: 3504 } });
        ({ player, time } = await scene.begin());

        // The yardstick: a door the player stands in, which 2004Scape opens the tick the click is handled
        const door = (await player.look(4)).entities.find(e => e.type === 'object' && e.id === 1533 && e.at.x === 2750 && e.at.y === 3504);
        await player.click(door!.ref, 'Open');
        for (let tick = 1; tick <= 10 && ticksToOpenDoorAtHand === -1; tick++) {
            await time.advance(1);
            const stillShut = (await player.look(4)).entities.some(
                e => e.type === 'object' && e.id === 1533 && e.at.x === 2750 && e.at.y === 3504,
            );
            if (!stillShut) {
                ticksToOpenDoorAtHand = tick;
            }
        }

        // A door walked up to: the south-west tower room's, closing the north edge of its tile, from inside the room
        await teleport(2750, 3492);
        const towerDoor = (await player.look(6)).entities.find(
            e => e.type === 'object' && e.id === 1533 && e.at.x === 2750 && e.at.y === 3495,
        );
        await player.click(towerDoor!.ref, 'Open');
        for (let tick = 1, shown = 0; tick <= 10; tick++) {
            await time.advance(1);
            const look = await player.look(6);
            if (!look.entities.some(e => e.type === 'object' && e.id === 1533 && e.at.x === 2750 && e.at.y === 3495)) {
                ticksShownInDoorwayBeforeItOpened = shown;
                break;
            }
            if (look.self.position.x === 2750 && look.self.position.y === 3495) {
                shown++;
            }
        }

        await teleport(2751, 3509);

        // Camelot's west staircase, its foot on the south side
        results.camelotFromFoot = await climb(1725, { x: 2750, y: 3510 }, { x: 2751, y: 3509 });
        await teleport(2751, 3506);
        results.camelotWalkedUp = await climb(1725, { x: 2750, y: 3510 }, { x: 2751, y: 3509 });

        // Keep Le Faye's ground-floor staircase, its foot on the south side
        await teleport(2769, 3400);
        results.keepWalkedUp = await climb(1722, { x: 2769, y: 3404 }, { x: 2769, y: 3403 });

        // Lumbridge castle's south staircase, climbed from the north
        await teleport(3206, 3210);
        results.lumbridgeWalkedUp = await climb(1738, { x: 3204, y: 3207 }, { x: 3205, y: 3209 });
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a player already at the foot of Camelot’s staircase up as soon as a door at hand opens', () => {
        expect(ticksToOpenDoorAtHand).toBeGreaterThan(0);
        expect(results.camelotFromFoot.ticksToClimb).toBe(ticksToOpenDoorAtHand);
    });

    it('opens a door the player walked up to a tick after they reach it, as a staircase is climbed', () => {
        expect(ticksShownInDoorwayBeforeItOpened).toBe(1);
    });

    it('shows a player who walked to the foot of Camelot’s staircase there for one tick, the step before scenery is used', () => {
        expect(results.camelotWalkedUp.ticksShownAtFoot).toBe(1);
    });

    it('shows a player who walked to the foot of Keep Le Faye’s staircase there for two ticks, its own arrive delay on top', () => {
        expect(results.keepWalkedUp.ticksShownAtFoot).toBe(2);
    });

    it('shows a player who walked to Lumbridge castle’s staircase there for one tick, as Camelot’s', () => {
        expect(results.lumbridgeWalkedUp.ticksToClimb).toBeGreaterThan(0);
        expect(results.lumbridgeWalkedUp.ticksShownAtFoot).toBe(1);
    });
});
