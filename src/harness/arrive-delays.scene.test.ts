import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How long a player who walked up to a piece of scenery stands beside it before it answers, counted in ticks of the
 * client's own view. 2004Scape's engine uses scenery no sooner than the tick after the player's last step; a script
 * that waits the arrive delay as well (p_arrivedelay) holds them a second tick. Bookcases, chests, drawers,
 * wardrobes, the mill's hopper controls and wheat do; flax does not.
 */
describe('scenery that waits the arrive delay', () => {
    type Tile = { x: number; y: number; level: number };
    type Effect = (observations: Observation[], look: Look) => boolean;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const shownBeside: Record<string, number> = {};
    let emptyHopperLineShownBeside = -1;

    const said =
        (text: string): Effect =>
        observations =>
            observations.some(
                o => o.type === 'message.ReceiveChatboxMessage' && String((o as { message?: unknown }).message).startsWith(text),
            );
    const becomes =
        (ids: number[], at: { x: number; y: number }): Effect =>
        (_, look) =>
            look.entities.some(e => e.type === 'object' && ids.includes(e.id!) && e.at.x === at.x && e.at.y === at.y);
    const animates: Effect = observations => observations.some(o => o.type === 'self.animation' && (o as { id?: number }).id !== -1);

    /**
     * Stands the player at `from`, clicks the object, and counts the ticks the client showed them on the tile they
     * used it from before the effect, by each of the given effects in turn.
     */
    const walkUpAndUse = async (
        from: Tile,
        id: number,
        at: { x: number; y: number },
        option: string,
        effects: Effect[],
    ): Promise<number[]> => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(from.x, from.y, from.level));
        await time.advance(3);
        const target = (await player.look(10)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!target) {
            throw new Error(`No object ${id} at ${at.x},${at.y} in view.`);
        }
        await player.click(target.ref, option);

        const positions: string[] = [];
        const counts: number[] = [];
        let next = 0;
        for (let tick = 0; tick < 20 && next < effects.length; tick++) {
            const { observations } = await time.advance(1);
            const look = await player.look(10);
            const here = `${look.self.position.x},${look.self.position.y}`;
            // A crop is stepped onto as it is picked: it was used from the tile before
            const usedFrom = here === `${at.x},${at.y}` ? positions[positions.length - 1] : here;
            while (next < effects.length && effects[next](observations, look)) {
                counts.push(positions.filter(position => position === usedFrom).length);
                next++;
            }
            positions.push(here);
        }
        return counts;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 39 });
        scene.placePlayer({ at: { x: 2759, y: 3514, level: 1 } });
        ({ player, time } = await scene.begin());

        // Camelot's first floor: a bookcase in the throne room, and a wardrobe off the south-east tower
        [shownBeside.bookcase] = await walkUpAndUse({ x: 2759, y: 3514, level: 1 }, 380, { x: 2759, y: 3517 }, 'Search', [
            said('You search the books'),
        ]);
        [shownBeside.wardrobeHand, shownBeside.wardrobe] = await walkUpAndUse(
            { x: 2765, y: 3499, level: 1 },
            388,
            { x: 2765, y: 3496 },
            'Open',
            [animates, becomes([389, 390], { x: 2765, y: 3496 })],
        );
        // Camelot's top floor: the chest by the locked door
        [shownBeside.chestHand, shownBeside.chest] = await walkUpAndUse({ x: 2750, y: 3493, level: 2 }, 375, { x: 2748, y: 3495 }, 'Open', [
            animates,
            becomes([378], { x: 2748, y: 3495 }),
        ]);
        // Lumbridge's mill, the top floor: an empty hopper says so before the wait, the lever goes after it
        [emptyHopperLineShownBeside, shownBeside.hopperControls] = await walkUpAndUse(
            { x: 3168, y: 3308, level: 2 },
            2718,
            { x: 3166, y: 3305 },
            'Operate',
            [said('You operate the empty hopper'), animates],
        );
        // The wheat field north of Lumbridge, and the flax field south of Seers' Village
        [shownBeside.wheat] = await walkUpAndUse({ x: 3163, y: 3295, level: 0 }, 313, { x: 3163, y: 3297 }, 'Pick', [animates]);
        [shownBeside.flax] = await walkUpAndUse({ x: 2741, y: 3446, level: 0 }, 2646, { x: 2745, y: 3447 }, 'Pick', [animates]);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('searches a bookcase two ticks after the player walks up', () => {
        expect(shownBeside.bookcase).toBe(2);
    });

    // OSRS's recordings of cupboards: cap1710 t243, t245 and t246, cap3241 t1963, t1965 and t1966
    it('puts the hand to a wardrobe two ticks after the player walks up, and opens it a tick later', () => {
        expect([shownBeside.wardrobeHand, shownBeside.wardrobe]).toEqual([2, 3]);
    });

    it('puts the hand to a chest two ticks after the player walks up, and opens it a tick later', () => {
        expect([shownBeside.chestHand, shownBeside.chest]).toEqual([2, 3]);
    });

    it('says an empty hopper is empty the tick after the player walks up, and pulls the lever a tick later', () => {
        expect(emptyHopperLineShownBeside).toBe(1);
        expect(shownBeside.hopperControls).toBe(2);
    });

    it('picks wheat two ticks after the player walks up, and flax one, as flax waits no arrive delay', () => {
        expect(shownBeside.wheat).toBe(2);
        expect(shownBeside.flax).toBe(1);
    });
});
