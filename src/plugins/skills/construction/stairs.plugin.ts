import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { type Home, homeOf, ownHomeOf } from './home';
import { MOST_ROOMS, type OwnedRoom, STAIRS, kindOf, planeOf, roomAt } from './owned-house';
import { type RoomKind, piecesOf, rooms } from './rooms';
import { removeRoom } from './rooms.plugin';
import { whileLoading } from './visits';

/**
 * A house's staircases: up to the hall above and down again, on the same tile. "Your house can support up to 2 floors high, and 1 floor below ground"
 * (Jagex's manual, article 2564, 28 August 2006); below ground is the dungeon's. At stairs that lead nowhere yet, an owner who is building may have the
 * hall at their head built there and then.
 *
 * UNVERIFIED (MF-130): every line and question, and that the hall is turned as the one below, are 2009scape's; it takes nothing for that hall, where here
 * it costs what it does on the room menu. A film of 2006-07 of an upper floor being built would settle them.
 */
const NOWHERE = "This doesn't seem to lead anywhere.";
const HALLS = ['skill_hall', 'quest_hall'];
/** Which of the house's floors a player is on. */
const floorOf = (player: Player, home: Home): number => home.placeOf(player.position).level;

/** The floor above the ground. */
const UPSTAIRS = 1;

const climbTo = (player: Player, level: number): void => {
    const { x, y } = player.position;
    player.teleport(new Position(x, y, planeOf({ level })), true, true);
};

/** Asks which of the halls to build, and builds it: the stairs below are its stairs. */
const buildAbove = async (player: Player, home: Home, below: OwnedRoom): Promise<void> => {
    const { house } = home;
    let answer: 'yes' | RoomKind | null = null;
    const line = (label: string, chosen: typeof answer): [string, DialogueTree] => [label, [execute(() => (answer = chosen))]];
    await dialogue(
        [player],
        [
            text => `These stairs don't seem to lead anywhere. Do you want to build a room at the top?`,
            options => [...line('Yes', 'yes'), 'No', []],
        ],
    );
    if (!answer) {
        return;
    }
    answer = null;
    await dialogue([player], [options => HALLS.flatMap(hall => line(rooms.get(hall)!.name, rooms.get(hall)!))]);
    const hall = answer as RoomKind | null;
    const place = { x: below.x, y: below.y, level: UPSTAIRS };
    const mayBuild = ownHomeOf(player) === home && home.building && house.rooms.includes(below) && !roomAt(house, place);
    if (!hall || !mayBuild || player.delayManager.isDelayed()) {
        return;
    }
    const refusal =
        house.rooms.length >= MOST_ROOMS
            ? 'You currently have the maximum amount of rooms available.'
            : player.skills.getLevel('construction', true) < hall.level
              ? `You need a Construction level of ${hall.level} to buy this room.`
              : coinsHeld(player) < hall.cost
                ? `You need ${hall.cost} coins to buy this room.`
                : null;
    if (refusal) {
        await dialogue([player], [text => refusal]);
        return;
    }
    payCoins(player, hall.cost);
    house.rooms.push({ kind: hall.key, ...place, turn: below.turn, pieces: { [STAIRS]: below.pieces[STAIRS] } });
    await whileLoading(player, () => home.compose());
};

const climb = async (player: Player, home: Home, level: number): Promise<void> => {
    const here = home.roomOf(player.position);
    if (!here || player.delayManager.isDelayed()) {
        return;
    }
    const there = level > UPSTAIRS || level < 0 ? undefined : roomAt(home.house, { ...here, level });
    if (there?.pieces[STAIRS]) {
        climbTo(player, level);
        return;
    }
    if (!there && level === UPSTAIRS && home.building && ownHomeOf(player) === home) {
        await buildAbove(player, home, here);
        return;
    }
    player.sendMessage(NOWHERE);
};

const go =
    (by: number): objectInteractionActionHandler =>
    ({ player }: ObjectInteractionAction) => {
        const home = homeOf(player);
        return home && climb(player, home, floorOf(player, home) + by);
    };

/** A spiral staircase's first option asks, but at its head, where there is only one way. */
const eitherWay: objectInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    if (floorOf(player, home) > 0) {
        return climb(player, home, floorOf(player, home) - 1);
    }
    let by = 0;
    await dialogue(
        [player],
        [
            options =>
                titled('What would you like to do?', ['Climb Up.', [execute(() => (by = 1))], 'Climb Down.', [execute(() => (by = -1))]]),
        ],
    );
    if (by && homeOf(player) === home) {
        await climb(player, home, floorOf(player, home) + by);
    }
};

const removeOther: objectInteractionActionHandler = async ({ player }) => {
    const home = ownHomeOf(player);
    if (!home?.building) {
        player.sendMessage('You can only do this in building mode.');
        return;
    }
    const here = home.roomOf(player.position);
    let by = 0;
    await dialogue(
        [player],
        [
            options =>
                titled('Remove which room?', [
                    'Room Above',
                    [execute(() => (by = 1))],
                    'Room Below',
                    [execute(() => (by = -1))],
                    'Cancel',
                    [],
                ]),
        ],
    );
    if (!here || !by || ownHomeOf(player) !== home || !home.building) {
        return;
    }
    const other = roomAt(home.house, { ...here, level: here.level + by });
    if (!other || kindOf(other).open) {
        await dialogue([player], [text => 'There is no room there to remove.']);
        return;
    }
    await removeRoom(player, home, other);
};

const staircases = HALLS.flatMap(hall => piecesOf(hall, STAIRS)).flatMap(({ objects }) => objects);
const on = (options: string, handler: objectInteractionActionHandler) => ({
    type: 'object_interaction' as const,
    objectIds: [...new Set(staircases)],
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:house_stairs',
    hooks: [on('climb-up', go(1)), on('climb-down', go(-1)), on('climb', eitherWay), on('remove-room', removeOther)],
} satisfies ContentPlugin;
