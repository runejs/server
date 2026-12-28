import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { isDying } from '@plugins/combat/core/combat-state';
import { takeOne } from '@plugins/items/take-one';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { waitsThere } from '@plugins/quests/waits-there';
import { CLIMB, Glide, glide, hurt, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { ORBS, Stage, animatesObject, burns, carries, gives, goesFrom, hasBurntAll, mapObject, notes, notesOf, shareOf } from './stages';
import { disarms, wantsToDisarm } from './traps';

/** The four orbs of light, the furnace they are burnt in and the well they keep shut: quest_upass.rs2, upass_obstacles.rs2, smelting.rs2. */

/** The one on the trap is a thing of the map's; what lies there with it only makes it a dot on the minimap (caveorb4dot). */
const TRAPPED = { orb: ORBS[0], object: 3361, dot: 'rs:orb_of_light:2529', x: 2382, y: 9668, goneFor: 50 };
export const DOT_ITEM = TRAPPED.dot;
const LOG = { id: 3338, x: 2380, y: 9667, swings: 458 };
/** human_blown_start, human_stunned and the stars, heard as they come. */
const BLOWN = { animation: 734, delay: 20, from: 20, to: 80 };
const STUNNED = { animation: 848, stars: 80, height: 124 };

const swingsLog = async (player: Player): Promise<void> => {
    await walkOverTo(player, new Position(TRAPPED.x + 1, TRAPPED.y, 0));
    await pDelay(0);
    animatesObject(player, LOG.swings, LOG.id, LOG.x, LOG.y);
    const lands = new Position(player.position.x + 5, player.position.y, 0);
    await glide(player, BLOWN.animation, BLOWN.delay, lands, BLOWN.from, BLOWN.to, Glide.WEST, 2);
    player.playAnimation(STUNNED.animation);
    player.playGraphics({ id: STUNNED.stars, height: STUNNED.height, delay: 0 });
    player.playSound('rs:sound/stunned');
    await pDelay(0);
    hurt(player, Math.min(5, shareOf(player, 20)));
    await pDelay(0);
};
export const takesTrappedOrb = ({ player }: { player: Player }): Promise<void> => onObstacle(player, () => swingsLog(player));

export const searchesOrbsRock = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!(await wantsToDisarm(player, `The rock appears to move slightly as you touch it... It's a trap!`))) {
        return;
    }
    await onObstacle(player, async () => {
        if (!(await disarms(player))) {
            player.sendMessage('...and fail, activating the trap!');
            await swingsLog(player);
            return;
        }
        const orb = mapObject(player, TRAPPED.object, TRAPPED.x, TRAPPED.y);
        if (!orb || !player.inventory.hasSpace() || carries(player, TRAPPED.orb) || notesOf(player).burnt?.includes(TRAPPED.orb)) {
            player.sendMessage('...and succeed, you hear it resetting after a few seconds.');
            return;
        }
        gives(player, TRAPPED.orb);
        leavesRock(player, orb);
        player.sendMessage('...and succeed long enough to take the Orb.');
    });
};
/** The orb and its dot, gone for all until they are back. */
const leavesRock = (player: Player, orb: LandscapeObject): void => {
    const { instance } = player;
    void instance.hideGameObjectTemporarily(orb, standsFor(TRAPPED.goneFor));
    const { worldItems } = instance.getTileModifications(new Position(TRAPPED.x, TRAPPED.y, 0)).mods;
    worldItems.filter(({ itemId, owner }) => itemId === gameId(TRAPPED.dot) && !owner).forEach(dot => instance.despawnWorldItem(dot));
};

/** The other three lie where they lie, one of each to a pack. */
export const refusesSecondOrb = (player: Player, itemId: number): string[] | undefined => {
    if (itemId === gameId(TRAPPED.dot)) {
        void takesTrappedOrb({ player });
        return [];
    }
    return ORBS.some(orb => gameId(orb) === itemId && carries(player, orb)) ? ['You are already carrying this orb.'] : undefined;
};

export const throwsOrbIntoFurnace = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const orb = ORBS.find(key => gameId(key) === item.itemId);
    if (!orb) {
        return;
    }
    player.sendMessage('You throw the glowing orb into the furnace...');
    if (!(await waitsThere(player, 2)) || !takeOne(player, orb)) {
        return;
    }
    burns(player, orb);
    player.sendMessage('Its light quickly dims and then dies.');
    if (await waitsThere(player, 2)) {
        player.sendMessage('You feel a cold shudder run down your spine.');
    }
};

const BELOW = new Position(2423, 9660, 0);
export const climbsIntoWell = ({ player }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        player.playAnimation(CLIMB);
        player.sendMessage('You climb into the well...');
        if (!hasBurntAll(player)) {
            await pDelay(1);
            player.sendMessage('... A mystical force seems to blast you out of the well!');
            await pDelay(1);
            player.sendMessage('... There must be some positive force nearby.');
            await pDelay(1);
            hurt(player, Math.min(player.skills.getLevel('hitpoints') - 1, 10));
            return;
        }
        const arrives = evenIfTheyLeave(player, () => {
            if (isDying(player)) {
                return;
            }
            player.teleport(BELOW.copy());
            goesFrom(player, Stage.overBridge, Stage.downWell);
        });
        await pDelay(0);
        player.sendMessage('You feel the grip of icy hands all around you...');
        await pDelay(0);
        arrives();
        player.sendMessage('... slowly dragging you further down into the caverns.');
    });

export const putsOrbInWell = async ({ player }: ItemOnObjectAction): Promise<void> => {
    player.sendMessage('You place the orb in the well...');
    if (await waitsThere(player, 2)) {
        player.sendMessage('A mystical force blasts the orb back out.');
        hurt(player, 3);
    }
};

const BY_THE_WELL = new Position(2418, 9674, 0);
export const climbsOutOfWell = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(CLIMB);
    player.sendMessage('You climb up in to the pipe...');
    if (await waitsThere(player, 0)) {
        player.teleport(BY_THE_WELL.copy());
        player.sendMessage('...and out of the well.');
    }
};

export const searchesCrate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the crate...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (notesOf(player).searchedCrate) {
        player.sendMessage('...but you find nothing.');
        return;
    }
    notes(player, { searchedCrate: true });
    player.sendMessage('...inside you find some food.');
    ['rs:salmon', 'rs:salmon', 'rs:meat_pie:0', 'rs:meat_pie:0'].forEach(food => gives(player, food));
};
