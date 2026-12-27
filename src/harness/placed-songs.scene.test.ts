import { findMusicTrack } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { ENTRANCE, allRooms } from '@plugins/minigames/mage-training-arena/rooms';
import { giveHouse } from '@plugins/skills/construction/owned-house';
import { arriveHome } from '@plugins/skills/construction/visits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A sample of the 2006 places given their songs from the OSRS Wiki's unlock areas, each a whole map region (or a set
 * of them) whose 435 map holds that place. Lunar Isle is split as the wiki's classic music mode splits it: The Lunar
 * Isle on the west side, Isle of Everywhere on the east. Tolna's Rift's anger room is upstairs, on plane 1.
 */
describe('songs placed by their unlock areas', () => {
    const PLACES = [
        { place: 'Lunar Isle, west', at: { x: 2090, y: 3915, level: 0 }, song: 'The Lunar Isle' },
        { place: 'Lunar Isle, east', at: { x: 2140, y: 3930, level: 0 }, song: 'Isle of Everywhere' },
        { place: 'the Lava Maze Dungeon', at: { x: 3040, y: 10270, level: 0 }, song: 'Attack 3' },
        { place: 'the Elemental Workshop II', at: { x: 1950, y: 5150, level: 0 }, song: 'Prime Time' },
        { place: "the Mos Le'Harmless Cave", at: { x: 3800, y: 9440, level: 0 }, song: 'Little Cave of Horrors' },
        { place: 'the anger room', at: { x: 2980, y: 5215, level: 1 }, song: 'Wrath And Ruin' },
        // Lost City 377's musicregion (May 2006)
        { place: 'the way to the Underground Pass', at: { x: 2400, y: 3290, level: 0 }, song: 'Underground Pass' },
        { place: 'the sea off the Piscatoris coast', at: { x: 2400, y: 3680, level: 0 }, song: 'Making Waves' },
        // Jagex's Music Guide (article 2534, June 2007): "Beneath Castle Wars", and "east side of Morytania Swamp"
        { place: 'beneath Castle Wars', at: { x: 2400, y: 9504, level: 0 }, song: 'Ready For Battle' },
        { place: 'the swamp north-west of Barrows', at: { x: 3550, y: 3360, level: 0 }, song: 'Night of The Vampyre' },
        { place: "the swamp's east shore", at: { x: 3585, y: 3255, level: 0 }, song: 'Night of The Vampyre' },
        // Tip.it's list of songs, 1 November 2006: "Grab the Evil Twin random event"
        { place: "the evil twin's room", at: { x: 1860, y: 5137, level: 0 }, song: 'Head To Head' },
        // Lost City 289, 2004scape and OSRS alike
        { place: "the barbarian outpost's lower floor", at: { x: 2548, y: 9951, level: 0 }, song: 'Legion' },
        { place: "the Yanille dungeon's northern half", at: { x: 2598, y: 9556, level: 0 }, song: 'Attack 4' },
        // Lost City 289 and 2004scape
        { place: "the Phoenix Gang's hideout", at: { x: 3244, y: 9782, level: 0 }, song: 'Garden' },
        // "Coastal area of Mos Le'Harmless" (2959): the squares with a shore outside the town (operator-rulings.md MT-33)
        { place: "Mos Le'Harmless, north of the town", at: { x: 3680, y: 3030, level: 0 }, song: "Life's A Beach!" },
    ];

    /** A song everyone has from the start: the 435's music tab has it always green. */
    const FREE = { place: 'Tutorial Island', at: { x: 3094, y: 3106, level: 0 }, song: 'Newbie Melody' };

    /** The rest of that island: the town and the Trouble Brewing ground keep their own songs. */
    const ISLAND = [
        { place: 'the town', at: { x: 3680, y: 2980, level: 0 }, song: 'In The Brine' },
        { place: 'east of the town', at: { x: 3740, y: 3000, level: 0 }, song: "Life's A Beach!" },
        { place: 'the Trouble Brewing ground', at: { x: 3808, y: 2954, level: 0 }, song: 'Trouble Brewing' },
        { place: 'its eastern edge', at: { x: 3842, y: 2954, level: 0 }, song: 'Trouble Brewing' },
        { place: 'the eastern shore', at: { x: 3843, y: 3000, level: 0 }, song: "Life's A Beach!" },
    ];

    /** The rooms of the Mage Training Arena, whose doors send out whoever has not come by them: a floor each, and the theatre's mazes private copies. */
    const ROOMS: Record<string, string> = {
        'Telekinetic Theatre': 'Mind Over Matter',
        "Alchemists' Playground": 'Golden Touch',
        'Enchantment Chamber': 'The Enchanter',
        'Creature Graveyard': 'Roll The Bones',
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let atHome: string | undefined;
    const heard = new Map<string, { playing: string | undefined; unlocked: string[] }>();
    let chat: string[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        const actor = scene.world.findPlayer(scene.username)!;
        const listenIn = (place: string): void => {
            const playing = actor.savedMetadata['currentSongIdPlaying'];
            heard.set(place, {
                playing: typeof playing === 'number' ? findMusicTrack(playing)?.songName : undefined,
                unlocked: actor.musicTracks.map(id => findMusicTrack(id)?.songName ?? `#${id}`),
            });
        };
        for (const { place, at } of [...PLACES, FREE, ...ISLAND]) {
            actor.teleport(new Position(at.x, at.y, at.level));
            await time.advance(2);
            listenIn(place);
        }
        actor.giveItem('rs:progress_hat');
        for (const room of allRooms()) {
            actor.teleport(room.out.copy());
            await time.advance(2);
            room.begin(actor);
            await time.advance(4);
            listenIn(room.name);
        }
        actor.teleport(ENTRANCE.copy());
        await time.advance(2);
        giveHouse(actor);
        arriveHome(actor, false);
        await time.advance(4);
        atHome = findMusicTrack(Number(actor.savedMetadata['currentSongIdPlaying']))?.songName;
        chat = (await player.look()).chat.map(line => line.text);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(Object.entries(ROOMS))("has the Mage Training Arena's %s play %s to who comes in by its portal", (room, song) => {
        expect(heard.get(room)?.playing).toBe(song);
        expect(heard.get(room)?.unlocked).toContain(song);
    });

    it.each(PLACES)('plays $song in $place', ({ place, song }) => {
        expect(heard.get(place)?.playing).toBe(song);
        expect(heard.get(place)?.unlocked).toContain(song);
    });

    it.each(ISLAND)("plays $song in $place, on Mos Le'Harmless", ({ place, song }) => {
        expect(heard.get(place)?.playing).toBe(song);
    });

    it("plays Home Sweet Home in a player's own house", () => {
        expect(atHome).toBe('Home Sweet Home');
    });

    it('plays a song that is free', () => {
        expect(heard.get(FREE.place)?.playing).toBe(FREE.song);
        expect(heard.get(FREE.place)?.unlocked).toContain(FREE.song);
    });

    // The chatbox tells of a new song only since February 2008
    it('says nothing of the new songs', () => {
        expect(chat.filter(text => /music/i.test(text))).toEqual([]);
    });
});
