import { findMusicTrack } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Each floor of the Stronghold of Security (July 2006) plays its own song, unlocked on arrival. The floors are one map
 * region each; the songs and places are from the RuneScape Wiki's unlock locations, and an OSRS capture (3275) hears
 * the same songs on floors 2-4.
 */
describe('Stronghold of Security music', () => {
    const FLOORS = [
        { floor: 'Vault of War', at: { x: 1860, y: 5240 }, song: 'Dogs of War' },
        { floor: 'Catacomb of Famine', at: { x: 2040, y: 5240 }, song: 'Food For Thought' },
        { floor: 'Pit of Pestilence', at: { x: 2125, y: 5255 }, song: 'Malady' },
        { floor: 'Sepulchre of Death', at: { x: 2355, y: 5215 }, song: 'Dance of Death' },
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const heard: { floor: string; playing: string | undefined; unlocked: string[] }[] = [];
    let chat: string[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        const actor = scene.world.findPlayer(scene.username)!;
        for (const { floor, at } of FLOORS) {
            actor.teleport(new Position(at.x, at.y, 0));
            await time.advance(2);
            const playing = actor.savedMetadata['currentSongIdPlaying'];
            heard.push({
                floor,
                playing: typeof playing === 'number' ? findMusicTrack(playing)?.songName : undefined,
                unlocked: actor.musicTracks.map(id => findMusicTrack(id)?.songName ?? `#${id}`),
            });
        }
        chat = (await player.look()).chat.map(line => line.text);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(FLOORS)('plays $song in the $floor', ({ floor, song }) => {
        const arrival = heard.find(entry => entry.floor === floor)!;
        expect(arrival.playing).toBe(song);
        expect(arrival.unlocked).toContain(song);
    });

    it.each(FLOORS)('tells the client $song is unlocked', ({ song }) => {
        expect(chat.some(text => text.includes('You have unlocked a new music track') && text.includes(song))).toBe(true);
    });
});
