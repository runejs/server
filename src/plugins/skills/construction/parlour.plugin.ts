import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { take } from 'rxjs/operators';
import { homeOf } from './home';
import { rooms } from './rooms';

/** What the furniture of the parlour is for: chairs to sit on, a fire to light, and books to take from the bookcase. */

const objectsOf = (spot: string): number[] =>
    rooms
        .get('parlour')!
        .spots.find(({ key }) => key === spot)!
        .pieces.flatMap(({ objects }) => objects);

const CHAIRS = objectsOf('chair_1');
/**
 * chair_sit, chair_get_up, and how one sits in each chair, square to the room or a corner turned: Jagex's names for them. The way down is recorded
 * for a workshop's stool (OSRS, cap91 ticks 22552 to 22559): over to it from a tile in front, late in the tick, sitting from the next; up again with
 * the first step away.
 */
const Sit = { down: [4103, 4104], up: [4105, 4106], first: 4073 };
const SIT_DELAY = 17;
/** The rocking chair has two pairs, still and rocking, and those after it stand two further. */
const ROCKING = 13583;
const seatedIn = (chair: number): number => {
    const place = CHAIRS.indexOf(chair);
    return Sit.first + 2 * (chair >= ROCKING ? place + 1 : place);
};
/** A corner turned. */
const DIAGONAL = 11;
/** Where a chair faces by its turn: south as it is made, then round with the clock. */
const FACING = [2, 3, 0, 1] as const;

const sitDown: objectInteractionActionHandler = async ({ player, object }) => {
    const { x, y, level, type, orientation, objectId } = object;
    const seat = new Position(x, y, level);
    const { instance } = player;
    if (player.delayManager.isDelayed() || [...instance.players.values()].some(({ position }) => position.equals(seat))) {
        return;
    }
    const turned = type === DIAGONAL ? 1 : 0;
    player.playAnimation({ id: Sit.down[turned], delay: SIT_DELAY });
    player.exactMove(seat, 30, FACING[orientation], true, SIT_DELAY);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    if (!player.position.equals(seat)) {
        return;
    }
    player.playAnimation(seatedIn(objectId) + turned);
    player.walkingQueue.movementEvent$.pipe(take(1)).subscribe(position => {
        // Not when they have left by other means, and walk somewhere else
        if (player.instance === instance && position.distanceBetween(seat) < 3) {
            player.playAnimation(Sit.up[turned]);
        }
    });
};

const FIREPLACES = objectsOf('fireplace');
const LOGS = 'rs:logs';
const TINDERBOX = 'rs:tinderbox';
/** poh_fireplace_light */
const LIGHT = 3658;
/**
 * "If you acquire some logs and tinderbox, use the logs with the fire, you will light the fireplace. The fire lasts for a nice amount of time before it
 * goes out, and you will be given a small amount of Firemaking experience" (Jagex's manual, article 2558, 28 August 2006).
 *
 * UNVERIFIED (MF-120): the 80 experience is OSRS's and 2009scape's; how long it burns, how long it takes to light, and what is said, 2009scape's. A
 * film of 2006-07 of one lit would settle them.
 */
const LIGHT_XP = 80;
const LIGHT_TICKS = 2;
const BURN_TICKS = 1000;

const isThere = (player: Player, object: LandscapeObject): boolean =>
    player.instance
        .getTileModifications(new Position(object.x, object.y, object.level))
        .mods.spawnedObjects.some(({ objectId }) => objectId === object.objectId);

const lightFire = async ({ player, object }: Pick<ObjectInteractionAction, 'player' | 'object'>): Promise<void> => {
    if (!homeOf(player) || player.delayManager.isDelayed()) {
        return;
    }
    if (!player.inventory.has(gameId(LOGS)) || !player.inventory.has(gameId(TINDERBOX))) {
        player.sendMessage('You need some logs and a tinderbox in order to light the fireplace.');
        return;
    }
    const { instance } = player;
    player.playAnimation(LIGHT);
    try {
        await player.delayManager.scriptDelay(LIGHT_TICKS - 1);
    } catch {
        return;
    }
    if (player.instance !== instance || !isThere(player, object) || !player.inventory.has(gameId(LOGS))) {
        return;
    }
    player.removeFirstItem(gameId(LOGS));
    player.skills.addExp('firemaking', LIGHT_XP);
    player.sendMessage('You light the fireplace.');
    const burning = { ...object, objectId: object.objectId + 1 };
    instance.despawnGameObject(object);
    instance.spawnGameObject(burning);
    await schedule(BURN_TICKS);
    // Gone with everything else if the house was put together anew meanwhile, or everybody has left it
    const { mods } = instance.getTileModifications(new Position(object.x, object.y, object.level));
    if (mods.spawnedObjects.includes(burning)) {
        instance.despawnGameObject(burning);
        instance.spawnGameObject(object);
    }
};

const useOnFireplace: itemOnObjectActionHandler = ({ player, object }) => lightFire({ player, object });

/**
 * "Bookcases in any room contain any useful quest books from quests you have completed, simply browse the bookcase for a book, remove it and read it"
 * (article 2558): the book of a quest that is built is here, and the guide to building, which OSRS's has too.
 *
 * UNVERIFIED (MF-121): the list in the chatbox is as OSRS had it until 2018, without its words; that a player has one of a book at a time, and that a
 * full pack takes none, are ours. A film of 2006-07 of a bookcase searched would settle them.
 */
const BOOKS: { book: string; quest?: string }[] = [{ book: 'rs:construction_guide' }, { book: 'rs:book', quest: 'rs:shield_of_arrav' }];

const searchBookcase: objectInteractionActionHandler = async ({ player }) => {
    if (!homeOf(player)) {
        return;
    }
    const books = BOOKS.filter(({ quest }) => !quest || player.getQuest(quest).complete);
    let wanted: string | null = null;
    await dialogue(
        [player],
        [options => [...books.flatMap(({ book }) => [findItem(book)!.name, [execute(() => (wanted = book))]]), 'Cancel', []]],
    );
    if (wanted && !player.hasItemInInventory(wanted)) {
        player.giveItem(wanted);
    }
};

export default {
    pluginId: 'rs:house_parlour',
    hooks: [
        { type: 'object_interaction', objectIds: CHAIRS, options: 'sit-on', walkTo: true, handler: sitDown },
        { type: 'object_interaction', objectIds: FIREPLACES, options: 'light', walkTo: true, handler: lightFire },
        { type: 'item_on_object', objectIds: FIREPLACES, itemIds: [LOGS, TINDERBOX], walkTo: true, handler: useOnFireplace },
        { type: 'object_interaction', objectIds: objectsOf('bookcase'), options: 'search', walkTo: true, handler: searchBookcase },
    ],
} satisfies ContentPlugin;
