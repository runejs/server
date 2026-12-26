import type { ObjectRef } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { type Player, registerPlayerOption } from '@engine/world/actor/player/player';
import { isAcrossEdge, passThroughDoor } from '@plugins/objects/doors/pass-through';
import { action as climb } from '@plugins/objects/ladders/ladder.plugin';
import { OPTION_BUTTONS, OPTION_WINDOWS, SELECT_BUTTONS, SELECT_WINDOW, challenge, forgetChallenge, select, setOption } from './challenge';
import { ALL_GAMES, type BoardGame, GAMES_ROOM, gameOfRoom, inGamesRoom } from './games';
import { INWARD_DOOR_IDS, swingInwards } from './inward-doors';
import { getUpFromTheTable } from './match';
import { rankOf, showRanks } from './ranks';

/**
 * The Burthorpe Games Room: "Whilst you can challenge players anywhere in the games rooms, there are two dedicated challenge rooms. If you go into one of
 * the rooms, you will see the board for the game appear on your main window. You will also be able to see your own rank and other players' ranks, when you
 * right click them. If you become experienced enough, you will be able to go up the ladder to the elite challenge room" (Jagex's manual, article 1978, 2
 * November 2006). The games themselves are plugins of their own (setBoardGame).
 */
const CHALLENGE = 'Challenge';
/** Lost City 377, for Draughts and Runelink. UNVERIFIED (GR-6): that it is the same for the other two. A film of 2006 or 2007 of one of their ladders would settle it. */
const EXPERIENCED = 1500;
const LOCKED_DOORS = ['rs:object/4631', 'rs:object/4632', 'rs:object/4640'] as const;

// The Duel Arena's too, which has it where one may challenge there
registerPlayerOption({ option: CHALLENGE, index: 0, placement: 'BOTTOM', onlyWhenShown: true });

/** The rank in the corner of the screen and, in place of the level, on the player: "(skill-1096)" (on film: 0FaoNp8lXK8, 25 October 2007). */
const showRankHere = (player: Player): void => {
    const here = gameOfRoom(player.position);
    for (const game of ALL_GAMES) {
        if (game !== here) {
            player.interfaceState.closeScreenOverlayWidget(game.rankOverlay);
        }
    }
    if (here) {
        player.interfaceState.openScreenOverlayWidget(here.rankOverlay);
    }
    player.showSkillTotal(here ? rankOf(player, here) : 0);
};

/** One's own way, for the Duel Arena gives and takes the same option. */
const offerChallenge = (player: Player, shown: boolean): void => player.showPlayerOption(CHALLENGE, shown, 'games-room');
const enters = (player: Player): void => {
    if (inGamesRoom(player.position)) {
        offerChallenge(player, true);
        showRanks(player);
        showRankHere(player);
    }
};
const leaves = (player: Player): void => {
    if (!inGamesRoom(player.position)) {
        forgetChallenge(player);
        offerChallenge(player, false);
    }
};

const mayGo = (player: Player, game: BoardGame, does: string): boolean => {
    if (rankOf(player, game) >= EXPERIENCED) {
        return true;
    }
    player.sendMessage(`You need a ${game.name} rank of at least ${EXPERIENCED} to ${does}.`);
    return false;
};

const objectOf = (id: number): ObjectRef => `rs:object/${id}`;
const climbs =
    (game: BoardGame): objectInteractionActionHandler =>
    details =>
        details.option === 'climb-up' && !mayGo(details.player, game, 'climb this ladder') ? undefined : climb(details);

/** The door lets anybody out, and those of experience in: the room is on the side of its own tile, away from the door's edge. */
const goesThrough =
    (game: BoardGame): objectInteractionActionHandler =>
    ({ player, object, position }) => {
        if (!isAcrossEdge(object, position, player) || mayGo(player, game, 'pass through this door')) {
            passThroughDoor(player, object, position);
        }
    };

const plugin: ContentPlugin = {
    pluginId: 'rs:games_room',
    hooks: [
        {
            type: 'player_init',
            handler: ({ player }) => {
                enters(player);
                getUpFromTheTable(player);
            },
        },
        { type: 'area_enter', areas: [GAMES_ROOM], handler: ({ player }) => enters(player) },
        { type: 'area_leave', areas: [GAMES_ROOM], handler: ({ player }) => leaves(player) },
        ...ALL_GAMES.flatMap((game): PluginHook[] => [
            { type: 'area_enter', areas: [game.room], handler: ({ player }) => showRankHere(player) },
            { type: 'area_leave', areas: [game.room], handler: ({ player }) => showRankHere(player) },
            {
                type: 'object_interaction',
                objectIds: [objectOf(game.ladders.up), objectOf(game.ladders.down)],
                options: ['climb-up', 'climb-down'],
                walkTo: true,
                handler: climbs(game),
            },
            { type: 'object_interaction', objectIds: objectOf(game.door), options: 'open', walkTo: true, handler: goesThrough(game) },
        ]),
        {
            type: 'object_interaction',
            objectIds: [...LOCKED_DOORS],
            options: 'open',
            walkTo: true,
            handler: ({ player }) => void player.sendMessage('This door is locked.'),
        },
        {
            type: 'object_interaction',
            objectIds: INWARD_DOOR_IDS.map(objectOf),
            options: ['open', 'close'],
            walkTo: true,
            handler: swingInwards,
        },
        {
            type: 'player_interaction',
            options: CHALLENGE.toLowerCase(),
            walkTo: true,
            handler: ({ player, otherPlayer }) => challenge(player, otherPlayer),
        },
        { type: 'button', widgetId: SELECT_WINDOW, buttonIds: SELECT_BUTTONS, handler: ({ player, buttonId }) => select(player, buttonId) },
        ...OPTION_WINDOWS.map(
            (widgetId): PluginHook => ({
                type: 'button',
                widgetId,
                buttonIds: OPTION_BUTTONS,
                handler: ({ player, buttonId }) => setOption(player, widgetId, buttonId),
            }),
        ),
    ],
};

export default plugin;
