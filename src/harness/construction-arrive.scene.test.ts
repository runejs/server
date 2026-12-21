import { openHouse } from '@plugins/skills/construction/house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * A room's door hotspot in the player's house opens the room builder two ticks after the player walks up to it, as
 * the build options of OSRS's house do (+2 in 96 of 96 recordings, rune-js-research's ARRIVE-TIMING.md; the house is
 * 31 May 2006 content, after 2004Scape, so OSRS is the reference): the engine uses scenery no sooner than the tick
 * after the last step, and the script waits the arrive delay as well.
 */
describe('building at a door hotspot in the house', () => {
    const DOOR_HOTSPOTS = [15313, 15314];
    const ROOM_BUILDER = 402;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let walked = 0;
    let shownBeside = -1;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41 });
        scene.placePlayer({ at: { x: 2954, y: 3224 } });
        ({ player, time } = await scene.begin());
        openHouse(scene.world.findPlayer(scene.username)!);
        await time.advance(5);

        const look = await player.look(10);
        const from = look.self.position;
        const hotspot = look.entities
            .filter(e => e.type === 'object' && DOOR_HOTSPOTS.includes(e.id!))
            .sort((a, b) => Math.hypot(a.at.x - from.x, a.at.y - from.y) - Math.hypot(b.at.x - from.x, b.at.y - from.y))[0];
        if (!hotspot) {
            throw new Error('No door hotspot in view in the house.');
        }
        await player.click(hotspot.ref, 'Build');

        const positions: string[] = [];
        for (let tick = 0; tick < 20; tick++) {
            await time.advance(1);
            const seen = await player.look(0);
            const here = `${seen.self.position.x},${seen.self.position.y}`;
            if (seen.interfaces.screen === ROOM_BUILDER) {
                shownBeside = positions.filter(position => position === here).length;
                walked = new Set(positions).size;
                break;
            }
            positions.push(here);
        }
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks up to the hotspot first', () => {
        expect(walked).toBeGreaterThan(1);
    });

    it('opens the room builder two ticks after the player walks up', () => {
        expect(shownBeside).toBe(2);
    });

    it('greets the player with no invented line on entering', async () => {
        expect((await player.look(1)).chat.map(line => line.text)).not.toContain('Welcome home.');
    });

    it('offers the 2006 choices for a room, and Cancel leaves the spot as it was', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        const rooms = () => JSON.stringify(self.metadata.customMap?.chunks);
        const before = rooms();
        // The parlour, first in the room menu
        await player.click(`widget:${(ROOM_BUILDER << 16) | 160}`);
        let options: string[] = [];
        for (let tick = 0; tick < 10 && !options.includes('Cancel'); tick++) {
            await time.advance(1);
            options = Object.values((await player.interfaces()).widgets)
                .flat()
                .map(widget => (widget as { text?: string }).text ?? '')
                .filter(Boolean);
        }
        expect(options).toEqual(expect.arrayContaining(['Rotate clockwise', 'Rotate anticlockwise', 'Build', 'Cancel']));
        expect(options).not.toContain('Accept');
        await talkThrough(player, time, ['Cancel']);
        expect(rooms()).toBe(before);
    });
});
