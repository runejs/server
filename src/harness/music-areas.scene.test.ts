import { findMusicTrack, findSongIdAt } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Music areas and a region's floors: walking out of Witchaven's music area (inside one map region) changes the song
 * on the step across the edge and on no other step; climbing between the Mage Training Arena's floors changes it per
 * floor; moving about inside a place sends nothing.
 */
describe('music areas', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let actor: Player;
    let sent: number[] = [];
    const name = (id: number | undefined): string | undefined => (id === undefined ? undefined : findMusicTrack(id)?.songName);

    // Each tick's tile and the songs sent on it
    const walk: { at: Position; sent: string[] }[] = [];
    const floors: { level: number; sent: string[] }[] = [];
    // A tour of the places set by area or floor, with a tile just outside each where it makes a point
    const TOUR = [
        { place: "Thammaron's throne room", at: [2720, 4896, 2], song: 'Throne of The Demon' },
        { place: 'the Ruins of Uzer below it', at: [2720, 4896, 0], song: 'Forgotten' },
        { place: 'the Tears of Guthix cavern', at: [3258, 9500, 2], song: 'The Power of Tears' },
        { place: "Juna's cave beside it", at: [3230, 9500, 2], song: 'Tears of Guthix' },
        { place: "Tolna's hopeless room", at: [3020, 5200, 0], song: 'No Way Out' },
        { place: "Tolna's confusion room", at: [3055, 5200, 0], song: 'Method of Madness' },
        { place: "Tolna's fear room", at: [3055, 5230, 0], song: 'Fear And Loathing' },
        { place: "Tolna's anger room", at: [3020, 5230, 0], song: 'Wrath And Ruin' },
        { place: 'the Miscellania and Etceteria Dungeon', at: [2580, 10260, 0], song: 'Corridors of Power' },
        { place: "the Giant Sea Snake's lair", at: [2615, 10290, 0], song: 'Slither and Thither' },
        { place: "the Warriors' Guild", at: [2850, 3545, 0], song: "Warriors' Guild" },
        { place: 'the Dorgeshuun mine', at: [3240, 9630, 0], song: 'The Lost Tribe' },
        { place: 'the cave west of the mine', at: [3210, 9630, 0], song: 'Harmony2' },
        { place: "the wyverns' caves", at: [3060, 9550, 0], song: 'Woe of The Wyvern' },
        { place: "the Champions' Challenge arena", at: [3170, 9758, 0], song: 'Victory Is Mine' },
        { place: "Pirates' Cove's galleon", at: [2215, 3800, 0], song: 'The Galleon' },
    ];
    const toured = new Map<string, string | undefined>();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 13 });
        scene.placePlayer({ at: { x: 2700, y: 3290 } });
        ({ player, time } = await scene.begin());
        actor = scene.world.findPlayer(scene.username)!;
        const playSong = actor.outgoingPackets.playSong.bind(actor.outgoingPackets);
        actor.outgoingPackets.playSong = (id: number) => {
            sent.push(id);
            playSong(id);
        };

        // North out of Witchaven, across the area's north edge, still in region 10803
        sent = [];
        await player.walkTo(2700, 3304);
        for (let tick = 0; tick < 20; tick++) {
            await time.advance(1);
            walk.push({ at: actor.position.copy(), sent: sent.map(id => name(id) ?? `#${id}`) });
            sent = [];
            if (actor.position.y >= 3304) {
                break;
            }
        }

        // The Ruins of Uzer and the throne room over them: a floor each, then a step on the same floor. Not the Mage Training Arena, which has
        // three: whoever is in one of its rooms without having come by its portal is sent out again
        for (const level of [0, 2, 2, 0]) {
            actor.teleport(new Position(2718 + floors.length, 4896, level));
            await time.advance(2);
            floors.push({ level, sent: sent.map(id => name(id) ?? `#${id}`) });
            sent = [];
        }

        for (const { place, at } of TOUR) {
            actor.teleport(new Position(at[0], at[1], at[2]));
            await time.advance(2);
            const playing = actor.savedMetadata['currentSongIdPlaying'];
            toured.set(place, typeof playing === 'number' ? name(playing) : undefined);
        }
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks out of Witchaven, within one region', () => {
        expect(walk.at(-1)!.at.y).toBeGreaterThanOrEqual(3304);
        expect(new Set(walk.map(step => ((step.at.x >> 6) << 8) | (step.at.y >> 6)))).toEqual(new Set([10803]));
    });

    it('changes the song on the step across the edge, and on no other', () => {
        const changes = walk.filter(step => step.sent.length > 0);
        expect(changes).toHaveLength(1);
        expect(changes[0].sent).toEqual(['Riverside']);
        const before = walk[walk.indexOf(changes[0]) - 1];
        expect(name(findSongIdAt(before.at) ?? undefined)).toBe('The Mollusc Menace');
        expect(name(findSongIdAt(changes[0].at) ?? undefined)).toBe('Riverside');
    });

    it('plays each floor of a place its own song, once', () => {
        expect(floors.map(floor => floor.sent)).toEqual([['Forgotten'], ['Throne of The Demon'], [], ['Forgotten']]);
    });

    it.each(TOUR)('plays $song in $place', ({ place, song }) => {
        expect(toured.get(place)).toBe(song);
    });
});
