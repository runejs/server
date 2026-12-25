import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { modeOf } from './dungeon';
import { type Home, homeOf } from './home';
import { roomAt } from './owned-house';
import { type Piece, piecesOf } from './rooms';
import { climbBy } from './stairs.plugin';

/**
 * The trapdoor in a throne room's floor and the ladder under it. It is opened and shut, with the same sound for both; whoever goes through bends to it or
 * reaches for the ladder, and is on the other side a tick later. From below the ladder opens it. Left open it falls shut by itself (OSRS, rsprox 2864
 * ticks 550 to 555, 2870 ticks 2499 to 2600 and 2881 ticks 6545 to 6586; 99 ticks in every one of 14 recordings).
 */
const SOUND = 'rs:sound/trapdoor_open';
/** human_reachforladder, down as well as up. */
const REACH = 828;
const STAYS_OPEN_TICKS = 99;

const trapdoors = piecesOf('throne_room', 'trapdoor');
const ladders = piecesOf('oubliette', 'ladder').flatMap(({ objects }) => objects);

const shut = (home: Home, open: LandscapeObject, piece: Piece): void => void home.swap(open, piece.objects[0]);

const swing = (home: Home, object: LandscapeObject, piece: Piece): void => {
    const open = home.swap(object, piece.open!);
    void schedule(STAYS_OPEN_TICKS).then(() => {
        // Not one that was shut or taken out meanwhile
        if (home.standingOn(object) === open) {
            shut(home, open, piece);
        }
    });
};

const pieceOf = ({ objectId }: LandscapeObject): Piece | undefined =>
    trapdoors.find(({ objects, open }) => [...objects, open].includes(objectId));

/** Has somebody in a house do something to its trapdoor. */
const withTrapdoor =
    (act: (player: Player, home: Home, object: LandscapeObject, piece: Piece) => unknown): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const home = homeOf(player);
        const piece = pieceOf(object);
        if (home && piece && !player.delayManager.isDelayed()) {
            await act(player, home, object, piece);
        }
    };

/** Through the floor, a tick after the player reaches out. */
const goThrough = async (player: Player, home: Home, by: number): Promise<void> => {
    player.playAnimation(REACH);
    await player.delayManager.scriptDelay(0);
    if (homeOf(player) === home) {
        await climbBy(player, home, by);
    }
};

const openFromBelow = (home: Home, ladder: LandscapeObject): void => {
    const here = home.placeOf(ladder);
    const above = roomAt(home.house, { ...here, level: here.level + 1 });
    const standing =
        above &&
        home
            .hotspotsIn(above)
            .map(hotspot => home.standingOn(hotspot))
            .find(object => object && pieceOf(object));
    const piece = standing && pieceOf(standing);
    if (piece && standing.objectId !== piece.open) {
        swing(home, standing, piece);
    }
};

const climbLadder: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (home && home.owner !== player && modeOf(home)) {
        player.sendMessage('Only the house owner can open the trapdoor from below during challenge mode.');
        return;
    }
    if (home && !player.delayManager.isDelayed()) {
        openFromBelow(home, object);
        await goThrough(player, home, 1);
    }
};

const shuts = trapdoors.flatMap(({ objects }) => objects);
const opens = trapdoors.map(({ open }) => open!);
const on = (objectIds: number[], options: string, handler: objectInteractionActionHandler) => ({
    type: 'object_interaction' as const,
    objectIds,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:house_trapdoor',
    hooks: [
        on(
            shuts,
            'open',
            withTrapdoor((player, home, object, piece) => {
                player.playSound(SOUND);
                swing(home, object, piece);
            }),
        ),
        on(
            opens,
            'close',
            withTrapdoor((player, home, object, piece) => {
                player.playSound(SOUND);
                shut(home, object, piece);
            }),
        ),
        on(
            opens,
            'go-down',
            withTrapdoor((player, home) => {
                player.playSound(SOUND);
                return goThrough(player, home, -1);
            }),
        ),
        on(ladders, 'climb', climbLadder),
    ],
} satisfies ContentPlugin;
