import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { showStage, stageStillThere } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { FUNGUS, PEAR, STEM, Stage, USED_SPELL, isInSwamp, stageOf, stepsOn } from './stages';

/**
 * The swamp made to blossom, with Filliman's scroll and with the blessed sickle: quest_druidspirit.rs2; the sickle's as recorded too (OSRS 1638
 * t4252, 1698 t7908 to 7986: the movement ten cycles on, the light over the player and the sound; a tick later all eight tiles about them, what
 * blossoms with a sound for each, and the prayer it takes).
 */
export const LOG = { bare: 3508, blossoming: 3509 } as const;
export const BRANCH = { bare: 3510, blossoming: 3511 } as const;
export const BUSH = { bare: 3512, blossoming: 3513 } as const;
const BLOSSOMS_FOR = 25;

const SHOWS = 263;
const Sound = {
    cast: 'rs:sound/cast_bloom',
    pick: 'rs:sound/pick',
} as const;
/** How often the cast is played, and at once: 17 of 17 in all recordings. */
const PLAYS = { cast: 35 };
/** What each is heard with as it blossoms, and how often that is played: 30 logs, 11 branches and 6 bushes in OSRS's recordings (1638, 1698, 1108, 1635, 1639). */
const HEARD: Record<number, [sound: string, plays: number]> = {
    [LOG.bare]: ['rs:sound/bloom_mushroom', 30],
    [BRANCH.bare]: ['rs:sound/bloom_branch', 1],
    [BUSH.bare]: ['rs:sound/bloom_pears', 1],
};
const SPELL = { movement: { id: 811, delay: 30 }, light: { height: 30, delay: 46 }, on: [LOG] };
const SICKLE = { movement: { id: 1100, delay: 10 }, light: { height: 150, delay: 15 }, on: [LOG, BRANCH, BUSH] };
const OVER_PLAYER = { id: 264, height: 200, delay: 30 };
const PRAYER_COSTS: [number, number] = [1, 7];

/**
 * Has whatever may blossom on the eight tiles do so, and says whether anything did.
 *
 * UNVERIFIED (CQ-113): the first always, every other one time in two: Lost City's own guess. Of several recorded casts in another swamp none did
 * anything (1698), of one in Mort Myre both logs (1638). A recording of many casts there would settle it.
 */
const blossoms = (
    player: Player,
    kinds: (typeof LOG | typeof BRANCH | typeof BUSH)[],
    light: { height: number; delay: number },
): boolean => {
    const { position, instance } = player;
    let isAny = false;
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            if (dx === 0 && dy === 0) {
                continue;
            }
            const at = new Position(position.x + dx, position.y + dy, position.level);
            instance.playGraphic(at, SHOWS, light.height, light.delay);
            for (const kind of kinds) {
                const { object } = activeWorld.findObjectAtLocation(player, kind.bare, at);
                if (object && (!isAny || random() < 0.5)) {
                    isAny = true;
                    player.playSound(...HEARD[kind.bare]);
                    void showStage(instance, object, kind.blossoming, BLOSSOMS_FOR);
                }
            }
        }
    }
    return isAny;
};

/** The scroll: good for one time that something comes of it. */
export const castsScroll = async ({ player, itemId, itemSlot }: ItemInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.blessed) {
        player.sendMessage('You need to be blessed before you can cast this spell.');
        return;
    }
    if (!isInSwamp(player.position)) {
        player.sendMessage('This spell has no effect outside of Mort Myre swamp.');
        return;
    }
    player.sendMessage('You cast the spell in the swamp.');
    if (!(await waitsThere(player, 1)) || player.inventory.items[itemSlot]?.itemId !== itemId) {
        return;
    }
    player.playAnimation(SPELL.movement);
    player.playSound(Sound.cast, PLAYS.cast);
    if (!blossoms(player, SPELL.on, SPELL.light)) {
        player.sendMessage('There is no suitable material to be affected in this area.');
        return;
    }
    player.inventory.set(itemSlot, { itemId: gameId(USED_SPELL), amount: 1 });
    stepsOn(player, Stage.blessed, Stage.castSpell);
};

/** The sickle: as often as one has the prayer for it, there and anywhere. */
export const castsSickle = async ({ player }: ItemInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.blessed) {
        player.sendMessage('You need to be blessed before you can cast this spell.');
        return;
    }
    const { prayer } = player.skills;
    if (prayer.level === 0) {
        player.sendMessage('You need some prayer points to activate the power of the sickle.');
        return;
    }
    player.playAnimation(SICKLE.movement);
    player.playSound(Sound.cast, PLAYS.cast);
    player.playGraphics(OVER_PLAYER);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    prayer.level = Math.max(0, prayer.level - randomBetween(...PRAYER_COSTS));
    if (prayer.level === 0) {
        player.sendMessage("You've run out of prayer points.");
    }
    if (blossoms(player, SICKLE.on, SICKLE.light)) {
        stepsOn(player, Stage.sickleBlessed, Stage.castSickle);
    }
};

const PICKS_LOW = 827;
const PICKS_HIGH = 832;
const HARVEST: Record<number, { bare: number; item: string; movement: number; told: string }> = {
    [LOG.blossoming]: { bare: LOG.bare, item: FUNGUS, movement: PICKS_LOW, told: 'You pick a mushroom from the log.' },
    [BRANCH.blossoming]: { bare: BRANCH.bare, item: STEM, movement: PICKS_LOW, told: 'You take a cutting from the budding branch.' },
    [BUSH.blossoming]: { bare: BUSH.bare, item: PEAR, movement: PICKS_HIGH, told: 'You pick a pear from the tree.' },
};

/** Whoever comes first, whosoever spell it was. */
export const picks = ({ player, object }: ObjectInteractionAction): void => {
    const { bare, item, movement, told } = HARVEST[object.objectId];
    if (!stageStillThere(player.instance, object)) {
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage('Your inventory is too full to take that.');
        return;
    }
    if (item === FUNGUS) {
        stepsOn(player, Stage.castSpell, Stage.pickedFungus);
    }
    stepsOn(player, Stage.castSickle, Stage.pickedWithSickle);
    player.sendMessage(told);
    player.playSound(Sound.pick);
    player.playAnimation(movement);
    player.giveItem({ itemId: gameId(item), amount: 1 });
    void showStage(player.instance, object, bare, 0);
};
