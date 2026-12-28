import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { World } from '@engine/world/world';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { WOODCUTTING_SOUNDS } from '@plugins/skills/woodcutting/woodcutting.constants';
import { chopsOwnTree } from '@plugins/skills/woodcutting/woodcutting.plugin';
import { aOrAn, called, farmOf, goesOn, nameOf, shows, swaps, swings, takes } from './acts';
import { type Crop, WEED_MINUTES, cropOn, crops, cure, fell, growsAgain, isGrown, kinds, patchOf, places, plant, stageEnds } from './farm';
import { CANS } from './shed';

/**
 * What takes longer than a season: trees, fruit trees, bushes, cactuses and the like, which begin in a pot, are found in perfect health once
 * they have grown, and bear again and again. Jagex's manual (1875, 2 November 2006); how picking, checking, planting a sapling and sowing in a
 * pot go is recorded in OSRS (1885), with its lines; the cactus' is on a film of 26 January 2007 (t8KBBpVzOP4, 0:13).
 *
 * UNVERIFIED (MR-82): how fast fruit, berries, spines and branches grow again; that a branch is cut without fail and an ill tree pruned at the
 * first try; how many roots a stump has; how the pot is filled; that a tree felled stands again as any other does, and a fruit tree falls at
 * the first swing; and the lines that refuse
 * something: the OSRS wiki's, or ours where it has none.
 */
const Seq = { FILLS_POT: 2287, PRUNES: 2275, PICKS_HIGH: 2280, PICKS_MIDDLE: 2281, DIGS: 830 };
const POT = 'rs:plant_pot';
const POT_OF_SOIL = 'rs:plant_pot:5354';
const TROWEL = 'rs:gardening_trowel';
export const SECATEURS = ['rs:secateurs', 'rs:magic_secateurs'];

const potted = [...crops].filter((entry): entry is [string, Crop & Required<Pick<Crop, 'pot'>>] => entry[1].pot !== undefined);
export const SAPLINGS = new Map(potted.map(([name, { pot }]) => [pot.sapling, name]));
const SEEDS = new Map(potted.map(([name, { seed }]) => [seed, name]));
const SOWN = new Map(potted.map(([name, { pot }]) => [pot.sown, name]));
const GROWS_INTO = new Map(potted.map(([, { pot }]) => [gameId(pot.watered), gameId(pot.sapling)]));

const hasTool = (player: Player, tool: string): boolean => {
    if (player.hasItemInInventory(tool)) {
        return true;
    }
    player.sendMessage(`You need ${aOrAn(nameOf(tool))} to do that.`);
    return false;
};

/** A swing of the axe, and it is down: there is no wood in it. */
const FRUIT_TREE_FALLS_AFTER = 4;

const setSlot = (player: Player, slot: number, key: string): void => {
    const item = { itemId: gameId(key), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

export const fillsPot = async (player: Player, object: string): Promise<void> => {
    const { crop, scarecrow, weeds } = patchOf(farmOf(player), object);
    if (crop || scarecrow) {
        player.sendMessage('You can only fill a plantpot from an empty farming patch.');
    } else if (weeds > 0) {
        player.sendMessage('This patch needs weeding first.');
    } else if (hasTool(player, TROWEL)) {
        swings(player, Seq.FILLS_POT, 'farming_fillplantpot');
        if (await takes(player, 2)) {
            swaps(player, POT, POT_OF_SOIL);
        }
    }
};

const slotOf = ({ usedItem, usedSlot, usedWithSlot }: ItemOnItemAction, item: string): number =>
    usedItem.itemId === gameId(item) ? usedSlot : usedWithSlot;
const keysOf = ({ usedItem, usedWithItem }: ItemOnItemAction): string[] =>
    [usedItem, usedWithItem].map(({ itemId }) => findItem(itemId)!.key);

/** Two seeds that the lines call trees, though their names do not (OSRS, recorded 24 times). */
const AS_TREES = new Map([
    ['rs:magic_seed', 'Magic Tree seed'],
    ['rs:spirit_seed', 'Spirit Tree seed'],
]);

const sowsInPot = (used: ItemOnItemAction): void => {
    const { player } = used;
    const seed = keysOf(used).find(key => SEEDS.has(key))!;
    if (!hasTool(player, TROWEL)) {
        return;
    }
    const slot = slotOf(used, seed);
    const left = player.inventory.amountInStack(slot) - 1;
    player.inventory.set(slot, left > 0 ? { itemId: gameId(seed), amount: left } : null);
    setSlot(player, slotOf(used, POT_OF_SOIL), crops.get(SEEDS.get(seed)!)!.pot!.sown);
    const name = nameOf(seed);
    const asTree = AS_TREES.get(seed) ?? (name.includes('tree') || !name.endsWith(' seed') ? name : name.replace(/ seed$/, ' tree seed'));
    player.sendMessage([`You sow ${aOrAn(asTree)} in the plantpot.`, 'It needs watering before it will grow.']);
};

const watersPot = (used: ItemOnItemAction): void => {
    const { player } = used;
    const keys = keysOf(used);
    const can = keys.find(key => CANS.includes(key))!;
    const sown = keys.find(key => SOWN.has(key))!;
    const left = CANS.indexOf(can);
    if (left === 0) {
        // OSRS 127, t15008
        player.sendMessage('You need to fill the watering can first.');
        return;
    }
    const { pot, seed } = crops.get(SOWN.get(sown)!)!;
    setSlot(player, slotOf(used, can), CANS[left - 1]);
    setSlot(player, slotOf(used, sown), pot!.watered);
    player.sendMessage(`You water the ${AS_TREES.get(seed)?.toLowerCase() ?? nameOf(seed)}.`);
};

/** What is used on what, in the pack. */
export const POTTING = [
    {
        items: [...SEEDS.keys()].map(item1 => ({ item1, item2: POT })),
        handler: ({ player }: ItemOnItemAction): void => {
            player.sendMessage('You should fill this plantpot with soil from an empty patch first.');
        },
    },
    { items: [...SEEDS.keys()].map(item1 => ({ item1, item2: POT_OF_SOIL })), handler: sowsInPot },
    { items: [...SOWN.keys()].flatMap(item1 => CANS.map(item2 => ({ item1, item2 }))), handler: watersPot },
];
export const EMPTY_POT = POT;

/** Watered seedlings are saplings a few minutes on, in the pack or in the bank ("just leave it in your inventory or bank while you wait"). */
export const potsGrow = (player: Player, now: number): void => {
    const farm = farmOf(player);
    const seedlings = [player.inventory, player.bank].flatMap(container =>
        container.items.flatMap((item, slot) => (item && GROWS_INTO.has(item.itemId) ? [{ container, item, slot }] : [])),
    );
    if (seedlings.length === 0) {
        delete farm.pots;
        return;
    }
    farm.pots ??= stageEnds(farm, now, WEED_MINUTES);
    if (farm.pots > now) {
        return;
    }
    delete farm.pots;
    for (const { container, item, slot } of seedlings) {
        const sapling = GROWS_INTO.get(item.itemId)!;
        const others = container === player.bank ? container.findIndex(sapling) : -1;
        if (others === -1) {
            container.set(slot, { ...item, itemId: sapling });
        } else {
            // In the bank they lie on one pile
            container.set(others, { itemId: sapling, amount: container.amountInStack(others) + item.amount });
            container.set(slot, null);
        }
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

export const plantsSapling = async (player: Player, object: string, sapling: string): Promise<void> => {
    const farm = farmOf(player);
    const name = SAPLINGS.get(sapling)!;
    const crop = crops.get(name)!;
    const { kind } = places.get(object)!;
    const saplingCalled = crop.pot!.called ?? nameOf(sapling);
    const refusal = (): string | undefined => {
        const patch = patchOf(farm, object);
        if (crop.kind !== kind) {
            return `You can only plant ${saplingCalled}s in ${aOrAn(kinds[crop.kind].called)}.`;
        }
        if (patch.crop) {
            return 'There is already something growing here.';
        }
        if (patch.weeds > 0) {
            return 'This patch needs weeding first.';
        }
        if (player.skills.getLevel('farming') < crop.level) {
            return `You must be a level ${crop.level} Farmer to plant those.`;
        }
        // "Only 1 at a time" (tip.it, 31 October 2006)
        const others = Object.values(farm.patches).filter(other => other.crop === name);
        return kind === 'spirit tree' && others.length > 0 ? 'You can only have one spirit tree growing at a time.' : undefined;
    };
    const refused = refusal();
    if (refused) {
        player.sendMessage(refused);
        return;
    }
    if (!hasTool(player, 'rs:spade')) {
        return;
    }
    swings(player, Seq.DIGS, 'digspade');
    if ((await takes(player, 1)) && !refusal() && swaps(player, sapling, POT)) {
        plant(farm, object, name, Date.now());
        shows(player, object);
        player.sendMessage(`You plant the ${saplingCalled}${kind === 'spirit tree' ? '' : ` in the ${called(object)}`}.`);
        player.skills.addExp('farming', crop.planting);
    }
};

const EXAMINED: Partial<Record<Crop['kind'], string>> = { bush: 'bush', cactus: 'cactus', 'spirit tree': 'Spirit Tree' };

/** "A Healthy Cactus" (Jagex, 11 July 2005), in the tick of the line (OSRS, 1863 t1850); no other plant has one. */
const HEALTHY_CACTUS = 'rs:jingle_9';

export const checks = (player: Player, object: string): void => {
    const patch = patchOf(farmOf(player), object);
    const crop = cropOn(patch);
    if (!crop?.checking || patch.checked || !isGrown(patch)) {
        return;
    }
    patch.checked = true;
    shows(player, object);
    player.sendMessage([`You examine the ${EXAMINED[crop.kind] ?? 'tree'} for signs of disease and find that it is in`, 'perfect health.']);
    player.skills.addExp('farming', crop.checking);
    if (crop.kind === 'cactus') {
        player.music.jingle(HEALTHY_CACTUS);
    }
};

/** One after another, until there is no more of it, or no room. */
export const picksFruit = async (player: Player, object: string): Promise<void> => {
    const farm = farmOf(player);
    const patch = patchOf(farm, object);
    const crop = cropOn(patch);
    while (crop?.bears && patch.checked && patch.fruit) {
        if (!player.inventory.hasSpace()) {
            player.sendMessage("You don't have enough inventory space to do that.");
            return;
        }
        player.playAnimation(crop.kind === 'bush' || crop.kind === 'cactus' ? Seq.PICKS_MIDDLE : Seq.PICKS_HIGH);
        if (!(await goesOn(player, 2)) || !patch.fruit) {
            return;
        }
        // UNVERIFIED (MT-64), heard in no recording and on no film: pick_cactus by Jagex's name for the sound alone.
        player.playSound(crop.kind === 'cactus' ? 'rs:sound/pick_cactus' : 'rs:sound/farming_pick');
        player.giveItem(gameId(crop.produce!));
        if (crop.kind === 'fruit tree') {
            player.sendMessage(`You pick ${aOrAn(nameOf(crop.produce!))}.`);
        } else if (crop.kind === 'cactus') {
            player.sendMessage('You carefully pick a spine from the cactus.');
        }
        player.skills.addExp('farming', crop.harvesting!);
        patch.fruit--;
        growsAgain(farm, object, Date.now());
        shows(player, object);
        if (patch.fruit > 0 && !player.inventory.hasSpace()) {
            player.sendMessage('You have run out of inventory space.');
            return;
        }
        if (patch.fruit > 0 && !(await goesOn(player, 1))) {
            return;
        }
    }
};

/** With the movement ended, which goes on for thirteen: vines cut with this movement and this sound (OSRS recording 1692, t349 to t352). */
const PRUNED_AFTER = 3;

/** Secateurs: what is ill is well again, and a grown willow gives its branches. */
export const prunes = async (player: Player, object: string): Promise<void> => {
    const farm = farmOf(player);
    const patch = patchOf(farm, object);
    const crop = cropOn(patch);
    const isIll = patch.health === 'ill' && kinds[places.get(object)!.kind].pruned;
    const hasBranches = crop?.cuts && patch.checked && !patch.stump;
    if (!isIll && !hasBranches) {
        player.sendMessage(patch.health === 'ill' ? 'You need plant cure for that.' : "This patch doesn't need pruning.");
        return;
    }
    if (!isIll && !patch.branches) {
        player.sendMessage('There are no branches on it to cut now.');
        return;
    }
    swings(player, Seq.PRUNES, 'farming_prune');
    if (!(await takes(player, PRUNED_AFTER))) {
        return;
    }
    player.stopAnimation();
    if (isIll) {
        cure(farm, object, Date.now());
        shows(player, object);
        player.sendMessage('You prune the diseased leaves. It is restored to health.');
    } else {
        patch.branches!--;
        growsAgain(farm, object, Date.now());
    }
    if (crop?.cuts) {
        giveOrDrop(player, { itemId: gameId(crop.cuts.item), amount: 1 });
    }
};

/** "Chop down": a tree for its logs, by the axe's own rules; a fruit tree, once it is bare, to be rid of it. */
export const chops = async (player: Player, object: string): Promise<void> => {
    const farm = farmOf(player);
    const patch = patchOf(farm, object);
    const crop = cropOn(patch);
    const stands = (): boolean => patchOf(farm, object) === patch && isGrown(patch) && patch.checked === true && !patch.stump;
    if (!crop || !stands()) {
        return;
    }
    if (crop.logs) {
        await chopsOwnTree(player, {
            logs: crop.logs,
            stands,
            falls: ticks => {
                fell(farm, object, Date.now() + ticks * World.TICK_LENGTH);
                shows(player, object);
            },
        });
        return;
    }
    const axe = bestAxe(player);
    if (!axe) {
        player.sendMessage([
            'You need an axe to chop down this tree.',
            'You do not have an axe which you have the woodcutting level to use.',
        ]);
        return;
    }
    player.playAnimation(axe.animationId);
    player.playSound(WOODCUTTING_SOUNDS.CHOP);
    if ((await goesOn(player, FRUIT_TREE_FALLS_AFTER)) && stands()) {
        player.stopAnimation();
        player.playSound(WOODCUTTING_SOUNDS.TREE_FALLS);
        fell(farm, object, undefined);
        shows(player, object);
    }
};

const MOST_ROOTS = 4;
const LEVELS_A_ROOT = 8;

/** With the stump come its roots, more for who knows more. */
export const digsUpRoots = (player: Player, { roots, level }: Crop): void => {
    if (roots) {
        const more = Math.floor((player.skills.getLevel('farming') - level) / LEVELS_A_ROOT);
        for (let root = 0; root < Math.min(MOST_ROOTS, 1 + Math.max(0, more)); root++) {
            giveOrDrop(player, { itemId: gameId(roots), amount: 1 });
        }
    }
};
