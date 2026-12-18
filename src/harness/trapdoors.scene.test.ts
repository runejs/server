import { Position } from '@engine/world/position';
import { TRAPDOOR_OPEN_TICKS } from '@plugins/objects/trapdoors/trapdoor.plugin';
import type { Observation } from './clock';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Edgeville's trapdoor over the dungeon, as 2004Scape's trapdoors.rs2 has it: Open and Close answer the tick after
 * the player's last step, as live OSRS opens a trapdoor (+1, rune-js-research's ARRIVE-TIMING.md); Climb-down bends
 * the player to it that tick and drops them into the dungeon below where they stand a tick later. An open trapdoor
 * shuts by itself after 500 ticks.
 */
describe("Edgeville's trapdoor", () => {
    const TRAPDOOR_AT = { x: 3097, y: 3468 };
    // West of it, in the open, with the trapdoor in view
    const START = { x: 3094, y: 3468, level: 0 };
    const SHUT = 1568;
    const OPEN = 1570;
    const BEND = 827;

    type Effect = (observations: Observation[], look: Look) => boolean;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const objectAt = (look: Look, id: number): boolean =>
        look.entities.some(e => e.type === 'object' && e.id === id && e.at.x === TRAPDOOR_AT.x && e.at.y === TRAPDOOR_AT.y);
    const bends: Effect = observations => observations.some(o => o.type === 'self.animation' && (o as { id?: number }).id === BEND);

    /**
     * Clicks the trapdoor and counts the ticks the client showed the player on the tile they used it from before the
     * effect (for a climb, which moves them with it, the last tile they stood on before it); -1 if it never came.
     */
    const use = async (id: number, option: string, effect: Effect, climbs = false): Promise<{ shownBeside: number; look: Look }> => {
        const target = (await player.look(12)).entities.find(
            e => e.type === 'object' && e.id === id && e.at.x === TRAPDOOR_AT.x && e.at.y === TRAPDOOR_AT.y,
        );
        if (!target) {
            throw new Error(`No object ${id} at ${TRAPDOOR_AT.x},${TRAPDOOR_AT.y} in view.`);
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
    let bent: { shownBeside: number; look: Look };
    let landed: { from: { x: number; y: number }; at: { x: number; y: number }; ticksAfterBend: number };
    let beforeReset: Look;
    let afterReset: Look;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 43 });
        scene.placePlayer({ at: START });
        ({ player, time } = await scene.begin());
        await time.advance(2);

        opened = await use(SHUT, 'Open', (_, look) => objectAt(look, OPEN));
        await standAt(START);
        closed = await use(OPEN, 'Close', (_, look) => objectAt(look, SHUT));

        // Opened again, and left open: the map has it shut again 500 ticks later
        await use(SHUT, 'Open', (_, look) => objectAt(look, OPEN));
        const openedOnTick = time.tick;
        await standAt(START);
        bent = await use(OPEN, 'Climb-down', bends);
        const from = bent.look.self.position;
        let ticksAfterBend = 0;
        let look = bent.look;
        while (look.self.position.y < 6400 && ticksAfterBend < 5) {
            await time.advance(1);
            ticksAfterBend++;
            look = await player.look(0);
        }
        landed = { from, at: look.self.position, ticksAfterBend };

        await standAt(START);
        await time.advance(openedOnTick + TRAPDOOR_OPEN_TICKS - 2 - time.tick);
        beforeReset = await player.look(12);
        await time.advance(3);
        afterReset = await player.look(12);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the tick after the player walks up', () => {
        expect(opened.shownBeside).toBe(1);
        expect(opened.look.chat.map(line => line.text)).toContain('The trapdoor opens...');
    });

    it('closes the tick after the player walks up', () => {
        expect(closed.shownBeside).toBe(1);
        expect(closed.look.chat.map(line => line.text)).toContain('You close the trapdoor.');
    });

    it('bends the player to it the tick after they walk up', () => {
        expect(bent.shownBeside).toBe(1);
        expect(bent.look.chat.map(line => line.text)).toContain('You climb down through the trapdoor...');
    });

    it('drops them into the dungeon below where they stood a tick later', () => {
        expect(landed.ticksAfterBend).toBe(1);
        expect(landed.at).toEqual({ x: landed.from.x, y: landed.from.y + 6400 });
    });

    it('shuts by itself 500 ticks after it was opened', () => {
        expect(objectAt(beforeReset, OPEN)).toBe(true);
        expect(objectAt(afterReset, SHUT)).toBe(true);
    });
});
