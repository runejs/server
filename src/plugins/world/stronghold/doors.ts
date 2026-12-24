import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { doorOpenOffset, onDoorAxis, stepThrough } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import * as floors from '../../../../data/config/stronghold/floors.json';
import { type Speaker, answersTheDoor, doorSays } from './questions';

/**
 * The doors of the Stronghold of Security, which are never seen to open: they take the player in and let them out behind (OSRS,
 * recorded, with animations and a sound the 435 cache has). They stand two and two, with a few tiles between. Coming from a room
 * the first lets a player by, and between the two the next one asks before it does (IMb-MoHY-lE, 5 November 2006).
 *
 * UNVERIFIED (SOS-4): that one turning back between two doors is asked as well. A film of it would settle it.
 */
const TAKEN_IN = 4282;
const LET_OUT = 4283;
const THROUGH_DOOR_SOUND = 'rs:sound/sos_through_door';

/**
 * How often a door between two asks nothing.
 *
 * UNVERIFIED (SOS-5): 2009scape's. Of the 22 or 23 on the film of 5 November 2006 one or two asked nothing. It asks in a fight as well,
 * which 2009scape's do not. More films counted would settle it.
 *
 * After a wrong answer the door begins again, this chance with it: another question comes by itself (IMb-MoHY-lE, 8:32), and once the same
 * answer that was followed by one there (6:15) was followed by the way through (e-ACKt36TYk, 27 October 2006, 6:10).
 */
const ASKS_NOTHING = 1 / 20;

/** A box of tiles: west, south, east, north. */
export type Box = number[];

export interface Floor {
    /** The object ids of its doors, the two leaves. */
    doors: number[];
    speaker: Speaker;
    /** The bits of passage between two doors. */
    gaps: Box[];
}

export const WAR: Floor = {
    doors: [16123, 16124],
    speaker: { npc: 'rs:gate_of_war', name: 'Gate of War' },
    gaps: floors.war.gaps,
};

export const FAMINE: Floor = {
    doors: [16065, 16066],
    speaker: { npc: 'rs:ricketty_door', name: 'Rickety Door' },
    gaps: floors.famine.gaps,
};

export const PESTILENCE: Floor = {
    doors: [16089, 16090],
    speaker: { npc: 'rs:oozing_barrier', name: 'Oozing Barrier' },
    gaps: floors.pestilence.gaps,
};

export const DEATH: Floor = {
    doors: [16043, 16044],
    speaker: { npc: 'rs:portal_of_death', name: 'Portal of Death' },
    gaps: floors.death.gaps,
};

/** The first door of all, by its row, on the way in: it asks nothing, and tells what is ahead. */
const FIRST_DOOR_Y = 5238;
const GREETING = [
    'Greetings Adventurer. This place is kept safe by the spirits within the doors. As you pass through you will be asked questions about security. Hopefully you will learn much from us.',
    'Please pass through and begin your adventure, beware of the various monsters that dwell within.',
];

export const betweenDoors = ({ gaps }: Floor, x: number, y: number): boolean =>
    gaps.some(([west, south, east, north]) => x >= west && x <= east && y >= south && y <= north);

/** The tile on the other side of a door from the player. */
const beyond = (player: Player, door: LandscapeObject): Position => {
    const [dx, dy] = onDoorAxis(player, door) ? doorOpenOffset(door) : [0, 0];
    return new Position(door.x + dx, door.y + dy, door.level);
};

/** Through the door. One it has spoken to is let out in the tick of the step, any other a tick after it. */
const passThrough = async (player: Player, door: LandscapeObject, spokenTo: boolean): Promise<void> => {
    const to = beyond(player, door);
    player.playAnimation(TAKEN_IN);
    player.playSound(THROUGH_DOOR_SOUND);
    await player.delayManager.scriptDelay(0);
    stepThrough(player, to);
    if (!spokenTo) {
        await player.delayManager.scriptDelay(0);
    }
    player.playAnimation(LET_OUT);
};

/**
 * UNVERIFIED (SOS-3): that a player says nothing behind the first door. "Oh my! I just got sucked through that door..." is on a film of
 * 11 November 2007 (Dv7w34ho6Lo) and recorded in OSRS, but neither on IMb-MoHY-lE nor on MAfWZ7x-cO0 of 23 April 2007. Both players
 * click the next door soon, which might have cut it short: a film of 2006 of somebody who waits there would settle it.
 */
export const openDoor =
    (floor: Floor): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const { x, y } = player.position;
        if (betweenDoors(floor, x, y)) {
            let spokenTo = false;
            let passes: boolean | undefined = false;
            while (!passes && random() >= ASKS_NOTHING) {
                spokenTo = true;
                passes = await answersTheDoor(player, floor.speaker);
                if (passes === undefined) {
                    return;
                }
            }
            await passThrough(player, object, spokenTo);
        } else if (floor === WAR && object.y === FIRST_DOOR_Y) {
            if (await doorSays(player, floor.speaker, GREETING)) {
                await passThrough(player, object, true);
            }
        } else {
            await passThrough(player, object, false);
        }
    };
