import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { streamOf } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { binOf, bins, looksOfBin } from './bins';
import {
    type Compost,
    type Crop,
    type Farm,
    type Patch,
    clear,
    cropOn,
    crops,
    cure,
    isGrown,
    kinds,
    looksOf,
    newFarm,
    passTime,
    patchOf,
    places,
    plant,
    putScarecrow,
} from './farm';
import { CANS } from './shed';

/**
 * What a player does at a patch. In 2006 a patch offered no more than to be inspected, harvested or picked, and the skill's guide: a tool
 * or a seed was used on it.
 *
 * The swings, their sounds and ticks, and the lines for planting, treating, harvesting, digging out and looking at a patch are recorded in
 * OSRS (1108, 1846, 1858, 2855 and 3282, and those TSPS read). Experience for compost: tip.it, 31 October 2006.
 *
 * UNVERIFIED (MR-78): the lines that refuse something, those for an ill and a dead crop, the question before a living one is dug up, the four
 * experience a weed gives, and how long the cure takes: OSRS's, or ours where it has none. A film of anyone farming in 2006 would settle them.
 */
const SAVED = 'farm';
export const rolls = streamOf('farming');

export const farmOf = (player: Player): Farm => {
    player.savedMetadata[SAVED] ??= newFarm(rolls);
    return player.savedMetadata[SAVED];
};

export const shows = (player: Player, object: string): void =>
    setVarbit(player, places.get(object)!.varbit, looksOf(patchOf(farmOf(player), object)));

export const showsBin = (player: Player, object: string): void =>
    setVarbit(player, bins.get(object)!, looksOfBin(binOf(farmOf(player), object)));

type PassesTime = (player: Player, hasJustCome: boolean) => void;
const others = new Map<string, PassesTime>();

/** Has something else that works by a farm's clock looked over with the patches, and shown to its player when they come. */
export const whenTimePasses = (key: string, passes: PassesTime): void => {
    others.set(key, passes);
};
export const timePassesElsewhere: PassesTime = (player, hasJustCome) => others.forEach(passes => passes(player, hasJustCome));

/** Every patch and bin as it is now, for one who has just come. The patches that changed while they were away. */
export const showsAll = (player: Player): Set<string> => {
    const farm = farmOf(player);
    const changed = passTime(farm, Date.now(), rolls);
    Object.keys(farm.patches)
        .filter(object => places.has(object))
        .forEach(object => shows(player, object));
    Object.keys(farm.bins ?? {})
        .filter(object => bins.has(object))
        .forEach(object => showsBin(player, object));
    return changed;
};

/** What has grown since, or fallen ill. */
export const showsChanges = (player: Player): Set<string> => {
    const changed = passTime(farmOf(player), Date.now(), rolls);
    changed.forEach(object => shows(player, object));
    return changed;
};

const Seq = { RAKES: 2273, DIBS: 2291, TREATS: 2283, WATERS: 2293, CURES: 2288, DIGS: 830, PICKS_HERB: 2282, PICKS_FLOWER: 2292 };
const WATER_DROPS = { id: 410, height: 92, delay: 0 };

export const swings = (player: Player, animation: number, sound: string): void => {
    player.playAnimation(animation);
    player.playSound(`rs:sound/${sound}`);
};

/** Something they do to the end: false when they are gone before it. */
export const takes = (player: Player, ticks: number): Promise<boolean> =>
    player.delayManager.applyDelay(ticks).then(
        () => true,
        () => false,
    );
/** Something they go on with until they do anything else. */
export const goesOn = (player: Player, ticks: number): Promise<boolean> =>
    player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK }).then(
        () => true,
        () => false,
    );

/** Whether something else takes this turn at a patch: a random event. */
const turnTaken = (player: Player, tool?: string): boolean => skillTurnTaken(player, { work: 'farming', tool });

export const nameOf = (item: string): string => findItem(item)!.name.toLowerCase();
export const called = (object: string): string => kinds[places.get(object)!.kind].called;
export const aOrAn = (name: string): string => `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;

/** One item in the pack becomes another: a bucket is emptied, a can has less in it. */
export const swaps = (player: Player, from: string, to: string): boolean => {
    const slot = player.inventory.findIndex(gameId(from));
    if (slot === -1) {
        return false;
    }
    player.inventory.set(slot, { itemId: gameId(to), amount: 1 });
    return true;
};

const takesSeeds = (player: Player, seed: string, amount: number): void => {
    const slot = player.inventory.findIndex(gameId(seed));
    const left = player.inventory.amountInStack(slot) - amount;
    player.inventory.set(slot, left > 0 ? { itemId: gameId(seed), amount: left } : null);
};

const WEED_EXPERIENCE = 4;

export const rakes = async (player: Player, object: string): Promise<void> => {
    const farm = farmOf(player);
    if (patchOf(farm, object).weeds === 0) {
        player.sendMessage("This patch doesn't need weeding right now.");
        return;
    }
    while (patchOf(farm, object).weeds > 0) {
        if (turnTaken(player, 'rs:rake')) {
            return;
        }
        swings(player, Seq.RAKES, 'farming_raking');
        if (!(await goesOn(player, 4))) {
            return;
        }
        const patch = patchOf(farm, object);
        if (patch.weeds === 0) {
            break;
        }
        const { scarecrow, compost, weeds } = patch;
        clear(farm, object, Date.now());
        Object.assign(patchOf(farm, object), { weeds: weeds - 1, scarecrow, compost });
        shows(player, object);
        giveOrDrop(player, { itemId: gameId('rs:weeds'), amount: 1 });
        player.skills.addExp('farming', WEED_EXPERIENCE);
    }
    player.stopAnimation();
};

const seedCalled = (crop: Crop, amount: number): string => (amount === 1 ? aOrAn(nameOf(crop.seed)) : `${amount} ${nameOf(crop.seed)}s`);

export const plantsSeed = async (player: Player, object: string, name: string): Promise<void> => {
    const farm = farmOf(player);
    const crop = crops.get(name)!;
    const { kind } = places.get(object)!;
    const { seed, seeds, level } = crop;
    const refusal = (): string | undefined => {
        const patch = patchOf(farm, object);
        if (crop.kind !== kind) {
            return `You can only plant ${nameOf(seed)}s in ${aOrAn(kinds[crop.kind].called)}.`;
        }
        if (patch.crop || patch.scarecrow) {
            return 'There is already something growing here.';
        }
        if (patch.weeds > 0) {
            return 'This patch needs weeding first.';
        }
        if (player.skills.getLevel('farming') < level) {
            return `You must be a level ${level} Farmer to plant those.`;
        }
        if (player.inventory.amount(gameId(seed)) < seeds) {
            return `You need ${seeds} seeds to plant ${aOrAn(called(object))}.`;
        }
        return player.hasItemInInventory('rs:seed_dibber') ? undefined : 'You need a seed dibber to plant seeds.';
    };
    const refused = refusal();
    if (refused) {
        player.sendMessage(refused);
        return;
    }
    if (turnTaken(player, 'rs:seed_dibber')) {
        return;
    }
    swings(player, Seq.DIBS, 'farming_dibbing');
    // The weeds may have come while they dibbed
    if (!(await takes(player, 3)) || refusal()) {
        return;
    }
    takesSeeds(player, seed, seeds);
    plant(farm, object, name, Date.now());
    shows(player, object);
    player.sendMessage(`You plant ${seedCalled(crop, seeds)} in the ${called(object)}.`);
    player.skills.addExp('farming', crop.planting);
};

const COMPOSTS: Record<string, { compost: Compost; experience: number }> = {
    'rs:compost': { compost: 'compost', experience: 18 },
    'rs:super_compost': { compost: 'supercompost', experience: 26 },
};
export const COMPOST_ITEMS = Object.keys(COMPOSTS);

export const treats = async (player: Player, object: string, item: string): Promise<void> => {
    const farm = farmOf(player);
    const { compost, experience } = COMPOSTS[item];
    const patch = patchOf(farm, object);
    if (patch.weeds > 0 || patch.scarecrow) {
        player.sendMessage('This patch needs weeding first.');
    } else if (patch.compost) {
        player.sendMessage(`This patch has already been treated with ${patch.compost}.`);
    } else if (patch.health === 'dead' || isGrown(patch)) {
        player.sendMessage("Composting it isn't going to make it get any bigger.");
    } else {
        swings(player, Seq.TREATS, 'farming_compost');
        if ((await takes(player, 2)) && !patchOf(farm, object).compost && swaps(player, item, 'rs:bucket')) {
            patchOf(farm, object).compost = compost;
            player.sendMessage(`You treat the ${called(object)} with ${compost}.`);
            player.skills.addExp('farming', experience);
        }
    }
};

export const waters = async (player: Player, object: string, item: string): Promise<void> => {
    const patch = patchOf(farmOf(player), object);
    if (!kinds[places.get(object)!.kind].watered || !patch.crop || patch.watered || patch.health || isGrown(patch)) {
        player.sendMessage("This patch doesn't need watering.");
        return;
    }
    const left = CANS.indexOf(item);
    if (left === 0) {
        player.sendMessage('Your watering can is empty.');
        return;
    }
    if (swaps(player, item, CANS[left - 1])) {
        swings(player, Seq.WATERS, 'farming_watering');
        player.playGraphics(WATER_DROPS);
        patch.watered = true;
        shows(player, object);
        await takes(player, 2);
    }
};

export const cures = async (player: Player, object: string): Promise<void> => {
    const farm = farmOf(player);
    const { health } = patchOf(farm, object);
    if (health === 'dead') {
        player.sendMessage([
            "It says 'Cure' not 'Resurrect'. Although death may arise from disease, it is not in",
            'itself a disease and hence cannot be cured. So there.',
        ]);
        return;
    }
    if (health !== 'ill') {
        player.sendMessage("This patch doesn't need curing.");
        return;
    }
    if (kinds[places.get(object)!.kind].pruned) {
        player.sendMessage('The cure is for small plants: this one has to be pruned with secateurs.');
        return;
    }
    // UNVERIFIED (MT-64), heard in no recording and on no film: farming_plantcure by Jagex's name for the sound alone.
    swings(player, Seq.CURES, 'farming_plantcure');
    if ((await takes(player, 2)) && patchOf(farm, object).health === 'ill' && swaps(player, 'rs:plant_cure', 'rs:vial')) {
        cure(farm, object, Date.now());
        shows(player, object);
        player.sendMessage('You treat the patch with the plant cure. It is restored to health.');
    }
};

/** Why something cannot be dug out yet. */
const mustWait = (patch: Patch): string | undefined => {
    const crop = cropOn(patch);
    if (!crop) {
        return patch.scarecrow ? undefined : "There aren't any crops in this patch to dig up.";
    }
    if (patch.health || patch.stump || !isGrown(patch)) {
        return undefined;
    }
    if (patch.fruit) {
        return 'You need to pick all that is on it first.';
    }
    return crop.stump === undefined ? undefined : 'You need to chop the tree down before you can dig up its stump.';
};

/** Dead things, stumps and scarecrows are dug out at once, and living things once they are sure. `roots` is what comes with a stump. */
export const digsOut = async (player: Player, object: string, roots: (crop: Crop) => void): Promise<void> => {
    const farm = farmOf(player);
    const patch = patchOf(farm, object);
    const refused = mustWait(patch);
    if (refused) {
        player.sendMessage(refused);
        return;
    }
    if (patch.crop && patch.health !== 'dead' && !patch.stump) {
        let isSure = false;
        await dialogue(
            [player],
            [
                text => 'Are you sure you want to dig up this patch?',
                options => [
                    'Yes, I want to clear it for new crops.',
                    [execute(() => (isSure = true))],
                    'No, I want to leave it as it is.',
                    [],
                ],
            ],
        );
        if (!isSure) {
            return;
        }
    }
    if (turnTaken(player, 'rs:spade')) {
        return;
    }
    const { stump, scarecrow } = patch;
    const stumpCalled = cropOn(patch)?.kind === 'fruit tree' ? 'fruit tree stump' : 'tree stump';
    player.sendMessage(stump ? `You start digging up the ${stumpCalled}.` : 'You start digging the farming patch...');
    swings(player, Seq.DIGS, 'digspade');
    if (!(await goesOn(player, 3))) {
        return;
    }
    swings(player, Seq.DIGS, 'digspade');
    if (!(await goesOn(player, stump ? 1 : 2))) {
        return;
    }
    const crop = cropOn(patch);
    clear(farm, object, Date.now());
    shows(player, object);
    if (scarecrow) {
        giveOrDrop(player, { itemId: gameId('rs:scarecrow'), amount: 1 });
    }
    if (stump && crop) {
        roots(crop);
    }
    player.sendMessage(stump ? `You dig up the ${stumpCalled}.` : 'You have successfully cleared this patch for new crops.');
};

/** "Make and place a scarecrow", by the skill's own guide. */
export const SCARECROW_LEVEL = 23;

export const standsScarecrow = (player: Player, object: string): void => {
    const farm = farmOf(player);
    const { crop, scarecrow, weeds } = patchOf(farm, object);
    if (places.get(object)!.kind !== 'flower') {
        player.sendMessage('A scarecrow belongs in a flower patch.');
    } else if (crop || scarecrow) {
        player.sendMessage('There is already something growing here.');
    } else if (weeds > 0) {
        player.sendMessage('This patch needs weeding first.');
    } else if (player.skills.getLevel('farming') < SCARECROW_LEVEL) {
        player.sendMessage(`You need a Farming level of ${SCARECROW_LEVEL} to place a scarecrow.`);
    } else if (player.removeFirstItem(gameId('rs:scarecrow')) !== -1) {
        player.playSound('rs:sound/farming_plant_scarecrow');
        putScarecrow(farm, object);
        shows(player, object);
        player.sendMessage('You place the scarecrow in the flower patch.');
    }
};

/** Magic secateurs, held: "they will increase the amount of vegetables, herbs or hops harvested by 10%" (Jagex's manual, 1885). */
const MORE_WITH_MAGIC = 1.1;

/** Whether this harvest is one of the patch's last. */
const takesALife = (player: Player, { odds }: Crop): boolean => {
    if (!odds) {
        return true;
    }
    const more = player.isItemEquipped('rs:magic_secateurs') ? MORE_WITH_MAGIC : 1;
    const [low, high] = odds.map(each => Math.floor(each * more));
    return !statRandom(player.skills.getLevel('farming'), low, high);
};

const emptied = (player: Player, object: string): void => {
    clear(farmOf(player), object, Date.now());
    shows(player, object);
};

/** A flower, or belladonna: all of it at once. */
const picksAll = async (player: Player, object: string, crop: Crop): Promise<void> => {
    if (crop.kind === 'belladonna' && !player.getEquippedItem('hands')) {
        player.sendMessage('You would need gloves to pick that: it is poisonous.');
        return;
    }
    if (player.inventory.getOpenSlotCount() < crop.amount!) {
        player.sendMessage("You don't have enough inventory space to do that.");
        return;
    }
    const isBelladonna = crop.kind === 'belladonna';
    swings(player, isBelladonna ? Seq.PICKS_HERB : Seq.PICKS_FLOWER, 'farming_pick');
    if ((await takes(player, 3)) && isGrown(patchOf(farmOf(player), object))) {
        for (let picked = 0; picked < crop.amount!; picked++) {
            player.giveItem(gameId(crop.produce!));
        }
        if (isBelladonna) {
            player.sendMessage('You pick some Deadly Nightshade.');
        }
        player.skills.addExp('farming', crop.harvesting!);
        emptied(player, object);
    }
};

/**
 * How a crop is taken, one every three ticks: heard as the player reaches for it, or as they have it; and the ticks till they have it. The rest is
 * dug. Mushrooms are recorded in OSRS (1846, ticks 10710 to 10715), herbs too (1108, tick 314).
 */
interface Swing {
    animation: number;
    reaches?: string;
    has?: string;
    ticks: number;
}
const DIGS: Swing = { animation: Seq.DIGS, reaches: 'digspade', ticks: 1 };
const SWINGS: Partial<Record<Crop['kind'], Swing>> = {
    herb: { animation: Seq.PICKS_HERB, has: 'pick', ticks: 1 },
    mushroom: { animation: Seq.PICKS_FLOWER, reaches: 'farming_pick', ticks: 2 },
};
const HARVEST_TICKS = 3;

/** "Harvest", or "pick" of what is gone when it has been picked. */
export const harvests = async (player: Player, object: string): Promise<void> => {
    const farm = farmOf(player);
    const crop = cropOn(patchOf(farm, object));
    if (!crop || !isGrown(patchOf(farm, object))) {
        return;
    }
    if (crop.amount !== undefined) {
        await picksAll(player, object, crop);
        return;
    }
    if (crop.picks === undefined && !player.hasItemInInventory('rs:spade')) {
        player.sendMessage('You need a spade to do that.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to do that.");
        return;
    }
    // Mushrooms are picked, with a line for each
    const isPicked = crop.picks !== undefined;
    if (!isPicked) {
        player.sendMessage(`You begin to harvest the ${called(object)}.`);
    }
    const swing = SWINGS[crop.kind] ?? DIGS;
    const patch = patchOf(farm, object);
    while (patch.lives) {
        // Vegetables and hops are dug up
        if (turnTaken(player, swing === DIGS ? 'rs:spade' : undefined)) {
            return;
        }
        player.playAnimation(swing.animation);
        if (swing.reaches) {
            player.playSound(`rs:sound/${swing.reaches}`);
        }
        if (!(await goesOn(player, swing.ticks)) || !patch.lives) {
            return;
        }
        if (!player.inventory.hasSpace()) {
            player.sendMessage("You don't have enough inventory space to do that.");
            return;
        }
        player.giveItem(gameId(crop.produce!));
        if (swing.has) {
            player.playSound(`rs:sound/${swing.has}`);
        }
        if (isPicked) {
            player.sendMessage('You pick a Bittercap mushroom.');
        }
        player.skills.addExp('farming', crop.harvesting!);
        if (takesALife(player, crop)) {
            patch.lives--;
            shows(player, object);
        }
        if (patch.lives === 0) {
            emptied(player, object);
            if (!isPicked) {
                player.sendMessage(`The ${called(object)} is now empty.`);
            }
            return;
        }
        if (!player.inventory.hasSpace()) {
            player.sendMessage('You have run out of inventory space.');
            return;
        }
        if (!(await goesOn(player, HARVEST_TICKS - swing.ticks))) {
            return;
        }
    }
};

const growthOf = (patch: Patch): string => {
    const crop = cropOn(patch);
    if (!crop) {
        if (patch.scarecrow) {
            return 'A scarecrow is standing in the patch.';
        }
        return patch.weeds > 0 ? 'The patch needs weeding.' : 'The patch is empty and weeded.';
    }
    const name = patch.crop!;
    if (patch.stump) {
        return `There is the stump of the ${name} in the patch.`;
    }
    if (patch.health === 'dead') {
        return `The ${name} in the patch has died.`;
    }
    if (patch.health === 'ill') {
        return `The ${name} in the patch is diseased and needs attending to before it dies.`;
    }
    return isGrown(patch)
        ? `The patch (${name}) is fully grown.`
        : `The patch has ${name} growing in it and is at state ${patch.stage + 1}/${crop.stages + 1}.`;
};

export const inspects = (player: Player, object: string): void => {
    const patch = patchOf(farmOf(player), object);
    const soil = patch.compost ? `The soil has been treated with ${patch.compost}.` : 'The soil has not been treated.';
    // One line in the recordings: more than the chatbox of 2006 is wide
    player.sendMessage([
        `This is ${aOrAn(called(object))}. ${soil}`,
        growthOf(patch),
        ...(patch.paid ? ['A nearby gardener is looking after this patch for you.'] : []),
    ]);
};
