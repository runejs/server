import { Position } from '@engine/world/position';
import { MANHOLE_OPEN_TICKS } from '@plugins/objects/manholes/manhole.plugin';
import type { Observation } from './clock';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Varrock's manhole, as 2004Scape's manholes.rs2 has it: Open pulls the cover off and lays it a tile south, Close puts
 * it back, Climb down drops the player into the sewer below where they stand, and the sewer's ladder brings them back
 * up. Each answers the tick after the player's last step, as live OSRS climbs down this manhole (+1 in 6 of 6,
 * rune-js-research's ARRIVE-TIMING.md), and an open manhole closes by itself after 400 ticks.
 */
describe("Varrock's manhole", () => {
    const MANHOLE = { x: 3237, y: 3458 };
    const COVER = { x: 3237, y: 3457 };
    // South-east of it, in the street, where OSRS players come from, with the cover in view
    const START = { x: 3240, y: 3455, level: 0 };
    const CLOSED = 881;
    const OPEN = 882;
    const COVER_ID = 883;
    const SEWER_LADDER = 1755;

    type Effect = (observations: Observation[], look: Look) => boolean;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const objectAt = (look: Look, id: number, at: { x: number; y: number }): boolean =>
        look.entities.some(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
    const said =
        (text: string): Effect =>
        observations =>
            observations.some(o => o.type === 'message.ReceiveChatboxMessage' && String((o as { message?: unknown }).message) === text);

    /**
     * Clicks the object and counts the ticks the client showed the player on the tile they used it from before the
     * effect (for a climb, which moves them with it, the last tile they stood on before it); -1 if it never came.
     */
    const use = async (
        id: number,
        at: { x: number; y: number },
        option: string,
        effect: Effect,
        climbs = false,
    ): Promise<{ shownBeside: number; look: Look }> => {
        const target = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!target) {
            throw new Error(`No object ${id} at ${at.x},${at.y} in view.`);
        }
        await player.click(target.ref, option);
        const positions: string[] = [];
        for (let tick = 0; tick < 20; tick++) {
            const { observations } = await time.advance(1);
            const look = await player.look(12);
            const here = `${look.self.position.x},${look.self.position.y}`;
            if (effect(observations, look)) {
                const usedFrom = climbs && positions.length ? positions[positions.length - 1] : here;
                return { shownBeside: positions.filter(position => position === usedFrom).length, look };
            }
            positions.push(here);
        }
        return { shownBeside: -1, look: await player.look(12) };
    };

    const standAt = async (at: { x: number; y: number; level: number }): Promise<void> => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };

    let opened: { shownBeside: number; look: Look };
    let closed: { shownBeside: number; look: Look };
    let climbedDown: { shownBeside: number; look: Look; from: { x: number; y: number } };
    let climbedUp: { look: Look };
    let afterReset: Look;
    let beforeReset: Look;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 42 });
        scene.placePlayer({ at: START });
        ({ player, time } = await scene.begin());
        await time.advance(2);

        opened = await use(CLOSED, MANHOLE, 'Open', (_, look) => objectAt(look, OPEN, MANHOLE));
        await standAt(START);
        closed = await use(COVER_ID, COVER, 'Close', (_, look) => objectAt(look, CLOSED, MANHOLE));

        // Opened again, and left open: the map has it closed again 400 ticks later
        await use(CLOSED, MANHOLE, 'Open', (_, look) => objectAt(look, OPEN, MANHOLE));
        const openedOnTick = time.tick;
        await standAt(START);
        let from = { x: 0, y: 0 };
        const down = await use(
            OPEN,
            MANHOLE,
            'Climb down',
            (_, look) => {
                if (look.self.position.y < 6400) {
                    from = { x: look.self.position.x, y: look.self.position.y };
                }
                return look.self.position.y > 6400;
            },
            true,
        );
        climbedDown = { ...down, from };
        const up = await use(SEWER_LADDER, { x: 3237, y: 9858 }, 'Climb-up', (_, look) => look.self.position.y < 6400, true);
        climbedUp = { look: up.look };

        await standAt(START);
        await time.advance(openedOnTick + MANHOLE_OPEN_TICKS - 2 - time.tick);
        beforeReset = await player.look(12);
        await time.advance(3);
        afterReset = await player.look(12);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the tick after the player walks up, laying the cover a tile south', () => {
        expect(opened.shownBeside).toBe(1);
        expect(objectAt(opened.look, COVER_ID, COVER)).toBe(true);
        expect(objectAt(opened.look, CLOSED, MANHOLE)).toBe(false);
    });

    it('closes from the cover the tick after the player walks up, and the cover is gone', () => {
        expect(closed.shownBeside).toBe(1);
        expect(objectAt(closed.look, COVER_ID, COVER)).toBe(false);
        expect(objectAt(closed.look, OPEN, MANHOLE)).toBe(false);
        expect(closed.look.chat.map(line => line.text)).toContain('You place the cover back over the manhole.');
    });

    it('is climbed down the tick after the player walks up, into the sewer below where they stood', () => {
        expect(climbedDown.shownBeside).toBe(1);
        expect(climbedDown.look.self.position).toEqual({ x: climbedDown.from.x, y: climbedDown.from.y + 6400 });
        expect(climbedDown.look.chat.map(line => line.text)).toContain('You climb down through the manhole.');
    });

    it("leads back up by the sewer's ladder", () => {
        expect(climbedUp.look.self.position.y).toBeLessThan(6400);
        expect(
            Math.abs(climbedUp.look.self.position.x - MANHOLE.x) + Math.abs(climbedUp.look.self.position.y - MANHOLE.y),
        ).toBeLessThanOrEqual(2);
    });

    it('closes by itself 400 ticks after it was opened', () => {
        expect(objectAt(beforeReset, OPEN, MANHOLE)).toBe(true);
        expect(objectAt(afterReset, CLOSED, MANHOLE)).toBe(true);
        expect(objectAt(afterReset, COVER_ID, COVER)).toBe(false);
    });
});
