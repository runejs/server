import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { standsFor } from '@engine/world/script-length';
import { MILL_FLOUR, MILL_GRAIN } from './hopper.plugin';

/** The millstones turning below, as the grain slides down (recorded, OSRS cap1098 t15538; Lost City). */
const MILLSTONES_SOUND = 2579;

const OPERATE_ANIMATION = 3571;
const OPERATE_SOUND = 2400;
const LEVER_PULLED_OBJECT = 2722;
/** Lost City's loc_change(hoppercontrol_inuse, 3). */
const LEVER_DOWN_TICKS = standsFor(3);
/**
 * The client config the flour bin's model reads: 1 shows flour in it, 0 shows it empty.
 */
export const FLOUR_BIN_CONFIG = 695;
/** What the bin holds, and the lines at its brim: Lost City 377's windmills.rs2, which lists them as OSRS's. */
const BIN_HOLDS = 30;

/**
 * Whatever grain the player had in the hopper becomes flour waiting in the bin below, all on the tick the lever is pulled:
 * animation, sounds and the line (OSRS cap1098, t15538; Lost City the same). An empty hopper says so at once, before the
 * arrive delay, as 2004Scape's script does; the lever is pulled after it.
 */
export const action: objectInteractionActionHandler = async details => {
    const { player } = details;
    const grain = player.savedMetadata[MILL_GRAIN] || 0;
    if (grain < 1) {
        player.sendMessage('You operate the empty hopper. Nothing interesting happens.');
    }
    if (details.arriveDelay) {
        await details.arriveDelay();
    }

    player.playAnimation(OPERATE_ANIMATION);
    player.playSound(OPERATE_SOUND);
    player.personalInstance.replaceGameObject(LEVER_PULLED_OBJECT, details.object, LEVER_DOWN_TICKS);

    if (grain < 1) {
        return;
    }
    const flour = player.savedMetadata[MILL_FLOUR] || 0;
    if (flour >= BIN_HOLDS) {
        player.sendMessage('The flour bin downstairs is full, I should empty it first.');
        return;
    }
    // On film: video doMzNSoNalU, 29 January 2007, at 2:49; Lost City the same
    player.sendMessage(`You operate the hopper. The grain slides down the chute.`);
    // The lever is sent a second time after the millstones, and is heard twice as loud: OSRS's recording (rev 240), and
    // lBk4UFWyPFU (25 February 2013) 2:52.96, where it stands at 2.01 times the film's other sounds
    player.playSound(MILLSTONES_SOUND);
    player.playSound(OPERATE_SOUND);
    player.savedMetadata[MILL_FLOUR] = flour + grain;
    player.savedMetadata[MILL_GRAIN] = 0;
    player.outgoingPackets.updateClientConfig(FLOUR_BIN_CONFIG, 1);
    if (flour + grain >= BIN_HOLDS) {
        player.sendMessage('The flour bin downstairs is now full.');
    }
};

export default {
    pluginId: 'rs:grain_hopper_controls',
    hooks: [
        {
            type: 'object_interaction',
            // The mills north of Lumbridge, in the Cooks' Guild, in Zanaris and north of Ardougne
            objectIds: ['rs:object/2718', 'rs:object/2719', 'rs:object/2720', 'rs:object/2721'],
            options: ['operate'],
            walkTo: true,
            handler: action,
        },
    ],
};
