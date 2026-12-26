import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { NOBODY } from '@plugins/world/nobody';
import { onObstacle } from '../agility/obstacles';
import { type Home, homeOf } from './home';
import { type OwnedRoom, kindOf } from './owned-house';

/**
 * Down a hole in a house's floor, and the landing by what is at the bottom (OSRS, rsprox 2530 ticks 1904 to 1913, 2872 tick 1196, 2873 ticks 1151 and 3963, 2885
 * ticks 4167 to 4172): ten hitpoints on the spikes, whatever the mode, and none anywhere else.
 */
/** desert_comedy_fall, and the dust it raises. */
const FALLS = { animation: 1950, dust: 354 };
/** human_fall_from_sky, and into water. */
const LANDS = { animation: 3640, inWater: 3641 };
const SPLASH = { id: 622, delay: 20, height: 0 };
const HALF = 'rs:sound/poh_pitfall_land_half';
const ON = {
    floor: 'rs:sound/poh_pitfall_land_floor',
    spikes: 'rs:sound/poh_pitfall_land_spikes',
    flame_pit: 'rs:sound/poh_pitfall_land_fire',
    tentacle_pool: 'rs:sound/poh_pitfall_land_water',
};
const SPIKED = 10;
export const HEARD = 5;

export const heardIn = (home: Home, { position }: { position: Position }, sound: string): void =>
    activeWorld.playLocationSound(position, home.instance.instanceId, sound, 1, HEARD);

/** Whether a tile is one of those in an oubliette's cage. */
export const isInCage = (home: Home, room: OwnedRoom, { x, y }: { x: number; y: number }): boolean => {
    const floor = kindOf(room).spots.find(({ within }) => within);
    return !!floor && home.hotspotsIn(room).some(object => floor.hotspots.includes(object.objectId) && object.x === x && object.y === y);
};

/** What a player in an oubliette's cage stands on, if it is anything but the floor. */
export const underfoot = (home: Home, { position }: Player): string | undefined => {
    const room = home.roomOf(position);
    return room?.pieces.floor && kindOf(room).below && isInCage(home, room, position) ? room.pieces.floor : undefined;
};

const land = (player: Player, home: Home): void => {
    const floor = underfoot(home, player);
    if (floor === 'tentacle_pool') {
        player.playAnimation(LANDS.inWater);
        player.playGraphics(SPLASH);
        heardIn(home, player, ON.tentacle_pool);
        return;
    }
    player.playAnimation(LANDS.animation);
    heardIn(home, player, HALF);
    heardIn(home, player, floor === 'spikes' || floor === 'flame_pit' ? ON[floor] : ON.floor);
    if (floor === 'spikes') {
        dealDamage(player, { damage: SPIKED, atOnce: true });
    }
};

export interface Fall {
    /** After how many ticks they are down there, and after how many more they lie there. */
    down: number;
    lies: number;
    /** After how many they are not to be seen any more, till they lie there: gone into the hole (OSRS, rsprox 2885 ticks 4167 to 4172). */
    gone?: number;
}

/** Has the player fall to this place. */
export const fall = (player: Player, to: Position, { down, lies, gone }: Fall): Promise<void> => {
    const home = homeOf(player);
    return onObstacle(player, async () => {
        player.playAnimation(FALLS.animation);
        player.playGraphics({ id: FALLS.dust, delay: 0, height: 0 });
        try {
            if (gone !== undefined) {
                await activeWorld.ticks(gone);
                player.stopAnimation();
                player.transformInto(NOBODY);
            }
            await activeWorld.ticks(down - (gone ?? 0));
            if (!home || homeOf(player) !== home) {
                return;
            }
            player.teleport(to, true, true);
            await activeWorld.ticks(lies);
        } finally {
            if (gone !== undefined) {
                player.transformInto(null);
            }
        }
        if (homeOf(player) === home) {
            land(player, home);
        }
    });
};
