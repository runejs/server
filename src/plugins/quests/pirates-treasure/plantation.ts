import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage } from '@plugins/objects/staged-object';
import {
    BANANA,
    CRATE_SIZE,
    CrateRum,
    Employer,
    type HuntState,
    KARAMJAN_RUM,
    PICKUP_TABLE,
    Stage,
    carried,
    stageOf,
    stateOf,
    updateState,
    worksFor,
} from './stages';

/**
 * Luthas's banana plantation on Karamja: the export crate by his house (2072) and the banana trees (2073 full to
 * 2077 with one left, 2078 bare). 2004scape's banana_crate.rs2 and banana_tree.rs2; the crate's Fill, which the 435
 * gives it and 2004scape does not, packs all the bananas carried at once, as OSRS's transcript has it.
 */

const PUT_DOWN = 'rs:sound/put_down';
const PICK = 'rs:sound/pick';

/** What the player sees searching the crate (2004scape's oploc1,bananacrate). */
export const crateContents = (state: Pick<HuntState, 'crateBananas' | 'crateRum'>): string[] => {
    const { crateBananas: bananas, crateRum: rum } = state;
    if (bananas === 0 && rum === CrateRum.none) {
        return ['The crate is completely empty.'];
    }
    if (bananas === 0 && rum === CrateRum.inCrate) {
        return ['There is some rum in here, although with no bananas to cover it.', 'It is a little obvious.'];
    }
    const lines = [
        bananas === CRATE_SIZE ? 'The crate is full of bananas.' : `The crate has ${bananas} banana${bananas === 1 ? '' : 's'} inside.`,
    ];
    if (rum === CrateRum.inCrate) {
        lines.push('There is also some rum stashed in here too.');
    }
    return lines;
};

export const searchCrate: objectInteractionActionHandler = ({ player }) => {
    crateContents(stateOf(player)).forEach(line => player.sendMessage(line));
};

const packed = (player: Player, message: string): void => {
    player.playSound(PUT_DOWN);
    player.playAnimation(PICKUP_TABLE);
    void dialogue([player], [text => message]);
};

/** Bananas packed into the crate, up to a full one. */
const packBananas = (player: Player, most: number, message: string): void => {
    const { crateBananas } = stateOf(player);
    if (crateBananas >= CRATE_SIZE) {
        player.sendMessage('The crate is already full.');
        return;
    }
    const packing = Math.min(most, CRATE_SIZE - crateBananas, carried(player, BANANA));
    for (let each = 0; each < packing; each++) {
        player.removeFirstItem(BANANA);
    }
    updateState(player, { crateBananas: crateBananas + packing });
    packed(player, message);
};

/** What the rum comes to in the crate (2004scape's banana_crate_pack_rum). */
export const rumIntoCrate = (stage: number | 'complete', crateRum: number): 'noReason' | 'inStore' | 'already' | 'stash' => {
    if (stage !== Stage.fetchRum) {
        return 'noReason';
    }
    if (crateRum === CrateRum.shipped) {
        return 'inStore';
    }
    return crateRum === CrateRum.inCrate ? 'already' : 'stash';
};

export const itemOnCrate: itemOnObjectActionHandler = ({ player, item }) => {
    if (!worksFor(stateOf(player), Employer.plantation)) {
        player.sendMessage('Why would I want to do that?');
        return;
    }
    if (item.itemId !== gameId(KARAMJAN_RUM)) {
        packBananas(player, 1, 'You pack a banana into the crate.');
        return;
    }
    switch (rumIntoCrate(stageOf(player), stateOf(player).crateRum)) {
        case 'noReason':
            player.sendMessage('I see no reason to do that.');
            return;
        case 'inStore':
            player.sendMessage("There is already some rum in Wydin's store, I should go and get that first.");
            return;
        case 'already':
            player.sendMessage("There's already some rum in here...");
            return;
        case 'stash':
            player.removeFirstItem(KARAMJAN_RUM);
            updateState(player, { crateRum: CrateRum.inCrate });
            packed(player, 'You stash the rum in the crate.');
    }
};

/** The 435's Fill: every banana carried goes in, as far as the crate holds. */
export const fillCrate: objectInteractionActionHandler = ({ player }) => {
    if (!worksFor(stateOf(player), Employer.plantation)) {
        player.sendMessage('Why would I want to do that?');
        return;
    }
    if (!player.inventory.has(BANANA)) {
        // UNVERIFIED (CQ-16): what Fill says without bananas; the game's usual answer.
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    // Full, it says so (SInMQzx1K1I, 15 May 2007, 2:54); short of that, OSRS's transcript
    const filled = stateOf(player).crateBananas + carried(player, BANANA) >= CRATE_SIZE;
    packBananas(player, CRATE_SIZE, filled ? 'You fill the crate with bananas.' : 'You pack all your bananas into the crate.');
};

/** How long a picked tree takes to grow its bananas back (2004scape's loc_change, 500). */
const REGROW_TICKS = standsFor(500);

/** Each tree's next stage as a banana is picked: full, four, three, two, one, bare. */
const NEXT_STAGE: Record<number, number> = { 2073: 2074, 2074: 2075, 2075: 2076, 2076: 2077, 2077: 2078 };

/**
 * A banana picked from a tree, for everyone (2004scape's oploc1,_banana_tree): the tree shows a banana fewer, and
 * grows back whole 500 ticks after the last pick.
 */
export const pickBanana: objectInteractionActionHandler = ({ player, object }) => {
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough room in your inventory.");
        return;
    }
    const next = NEXT_STAGE[object.objectId];
    if (next === undefined) {
        return;
    }
    void showStage(player.instance, object, next, REGROW_TICKS);
    giveOrDrop(player, { itemId: gameId(BANANA), amount: 1 });
    player.sendMessage('You pick a banana.');
    player.playSound(PICK);
};

export const searchBareTree: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('There are no bananas left on the tree.');
};
