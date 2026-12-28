import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { LEATHER, NEEDLE, THREAD, stateOf, update } from './stages';

/** The water wheel in the north and the bellows in the east that it drives: elemental_water.rs2 and elemental_air.rs2, less what the rework changed. */
export const Control = { west: 3404, east: 3403 } as const;
export const Lever = { water: 3406, air: 3409 } as const;
export const BELLOWS = 3407;

const LEVER_PULLED = 3417;
const LEVER_STAYS = standsFor(3);
/** elem1_qip_turn_valve and elem1_qip_bellow_repair. */
const [TURNS_VALVE, STITCHES] = [4861, 4863];
/** p_delays: each comes to something as its movement ends (170 and 239 client cycles of the cache's). UNVERIFIED (MF-197): that it does. */
const [TILL_IT_TURNS, TILL_IT_HOLDS] = [5, 7];

export const turnsControl = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (stateOf(player).wheelTurns) {
        player.sendMessage('Now that the water wheel is running, the valve seems locked off.');
        return;
    }
    player.sendMessage('You turn the handle.');
    player.playAnimation(TURNS_VALVE);
    player.playSound('rs:sound/squeaky_valve');
    if (!(await waitsThere(player, TILL_IT_TURNS))) {
        return;
    }
    const { west, east } = stateOf(player);
    if (object.objectId === Control.west) {
        update(player, { west: !west });
    } else if (!west) {
        // It does not move while the western one is green
        update(player, { east: !east });
    }
};

const pulls = ({ player, object }: ObjectInteractionAction): void => {
    player.sendMessage('You pull the lever.');
    void showStage(player.instance, object, LEVER_PULLED, LEVER_STAYS);
};

export const pullsWaterLever = (action: ObjectInteractionAction): void => {
    const { player } = action;
    const { west, east, wheelTurns } = stateOf(player);
    pulls(action);
    if (wheelTurns) {
        player.playSound('rs:sound/water_wheel_stop');
        player.sendMessage('You hear the sound of a water wheel coming to a standstill.');
        update(player, { wheelTurns: false, bellowsPump: false });
    } else if (west && east) {
        player.playSound('rs:sound/water_wheel_start');
        player.sendMessage('You hear the sound of a water wheel starting up.');
        update(player, { wheelTurns: true });
    } else {
        player.playSound('rs:sound/sluice_gate');
        player.sendMessage('You hear the sound of the flow gates resetting.');
        update(player, { west: false, east: false });
    }
};

export const pullsAirLever = (action: ObjectInteractionAction): void => {
    const { player } = action;
    const { wheelTurns, bellowsMended, bellowsPump } = stateOf(player);
    pulls(action);
    player.playSound('rs:sound/lever');
    if (bellowsPump) {
        player.sendMessage('The bellows stop pumping air.');
        update(player, { bellowsPump: false });
    } else if (!wheelTurns) {
        player.sendMessage('Nothing happens, the lever resets itself.');
    } else if (!bellowsMended) {
        player.sendMessage('The bellows pump air out of the hole.');
        player.sendMessage('Looks like they need fixing. You reset the lever.');
    } else {
        player.sendMessage('The bellows pump air down the pipe.');
        update(player, { bellowsPump: true });
    }
};

const CRAFTING_NEEDED = 20;
const whyNotMended = (player: Player): string | null => {
    if (stateOf(player).bellowsMended) {
        return 'The bellows already look fixed to you.';
    }
    if (player.skills.getLevel('crafting') < CRAFTING_NEEDED) {
        return 'You need a Crafting level of 20 to fix this.';
    }
    return [NEEDLE, LEATHER, THREAD].every(key => player.inventory.has(key))
        ? null
        : 'You need a piece of leather, some thread and a needle to fix this.';
};

export const mendsBellows = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const refusal = whyNotMended(player);
    if (refusal) {
        player.sendMessage(refusal);
        return;
    }
    player.playAnimation(STITCHES);
    // Nothing is used up by whoever leaves it half done
    if (!(await waitsThere(player, TILL_IT_HOLDS)) || whyNotMended(player)) {
        return;
    }
    player.removeFirstItem(THREAD);
    player.removeFirstItem(LEATHER);
    player.sendMessage('You stitch the leather over the hole in the bellows.');
    update(player, { bellowsMended: true });
};
