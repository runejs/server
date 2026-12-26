import { Position } from '@engine/world/position';
import { PLAYER_RESPAWN } from '@plugins/combat/core/death';
import { freeTileAround, isFree } from '@plugins/combat/core/squares';
import { HEALERS_COME_AT } from '@plugins/minigames/tzhaar/waves';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Whoever lands about a place lands where one could walk straight to it (Lost City 377's `map_findsquare` with `lineofwalk`), so the place
 * itself must be one to stand on: about a blocked one nobody would find a tile, and they would all land in the rock.
 */
const DRAWS = 2000;

/** The landings in the Abyss that are measured (RC-27): by the blockage's object, OSRS recording 1636 twice and film i6M9tXO5u9o, 19 June 2006. */
const LANDED = [
    { blockage: 7152, at: '3063,4824' },
    { blockage: 7143, at: '3026,4808' },
    { blockage: 7151, at: '3059,4836' },
];
const FIRST_BLOCKAGE = 7142;

describe('the places one lands about', () => {
    let scene: Scene;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    /** Plugins ask for items as they are read, which are there once the scene is. */
    const jewellery = () => import('@plugins/items/teleports/teleport-jewellery.plugin');
    const ringOfLife = () => import('@plugins/combat/ring-of-life.plugin');
    const abyss = () => import('@plugins/skills/runecrafting/abyss-teleport.plugin');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4131 });
        scene.placePlayer({ at: { x: PLAYER_RESPAWN.x, y: PLAYER_RESPAWN.y }, skills: { hitpoints: 99, defence: 99 } });
        ({ time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** The tiles drawn about a place, with the player there so that its map is loaded. */
    const drawnAbout = async (place: Position, within: number): Promise<Set<string>> => {
        self().teleport(place.copy());
        await time.advance(2);
        const draws = Array.from({ length: DRAWS }, () => freeTileAround(self(), place, 0, within));
        return new Set(draws.map(tile => (tile ? `${tile.x},${tile.y}` : 'none')));
    };

    it('can be stood on, and have other tiles about them with a way there', async () => {
        const { JEWELS } = await jewellery();
        const { LANDS_WITHIN: RING_LANDS_WITHIN } = await ringOfLife();
        const { BEFORE_THE_BLOCKAGE, LANDS_WITHIN: ABYSS_LANDS_WITHIN } = await abyss();
        const places = [
            { name: 'the ring of life', at: PLAYER_RESPAWN, within: RING_LANDS_WITHIN },
            ...JEWELS.flatMap(({ destinations }) => destinations)
                .filter(({ spread }) => spread > 0)
                .map(({ option, at, spread }) => ({ name: option, at, within: spread })),
            ...HEALERS_COME_AT.map(({ x, y }) => ({ name: `the healers at ${x},${y}`, at: new Position(x, y, 0), within: 1 })),
            ...BEFORE_THE_BLOCKAGE.map((at, layout) => ({ name: `the Abyss, layout ${layout}`, at, within: ABYSS_LANDS_WITHIN })),
        ];
        const wrong: string[] = [];
        for (const { name, at, within } of places) {
            const drawn = await drawnAbout(at, within);
            if (!isFree(self(), at) || drawn.has('none') || drawn.size < 4) {
                wrong.push(`${name}: stands ${isFree(self(), at)}, ${drawn.size} tiles`);
            }
        }
        expect(wrong).toEqual([]);
    }, 300_000);

    it('have among them every landing in the Abyss that is measured', async () => {
        const { BEFORE_THE_BLOCKAGE, LANDS_WITHIN } = await abyss();
        const missed: string[] = [];
        for (const { blockage, at } of LANDED) {
            if (!(await drawnAbout(BEFORE_THE_BLOCKAGE[blockage - FIRST_BLOCKAGE], LANDS_WITHIN)).has(at)) {
                missed.push(`${at} by ${blockage}`);
            }
        }
        expect(missed).toEqual([]);
    }, 120_000);
});
