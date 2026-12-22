import { buttonActionHandler } from '@engine/action/pipe/button.action';
import { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { ContentPlugin } from '@engine/plugins/plugin.types';
import { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { take } from 'rxjs/operators';

/** Every spinning wheel in the 435 cache: the common one, Rellekka's and the elves'. */
const WHEELS = ['rs:object/2644', 'rs:object/4309', 'rs:object/8748'];

interface Spinnable {
    input: number | number[];
    output: number;
    experience: number;
    requiredLevel: number;
}

interface SpinnableButton {
    shouldTakeInput: boolean;
    count: number;
    spinnable: Spinnable;
}

const ballOfWool: Spinnable = {
    input: gameId('rs:wool'),
    output: gameId('rs:ball_of_wool'),
    experience: 2.5,
    requiredLevel: 1,
};
const bowString: Spinnable = {
    input: gameId('rs:flax'),
    output: gameId('rs:bow_string'),
    experience: 15,
    requiredLevel: 10,
};
const rootsCbowString: Spinnable = {
    input: [gameId('rs:oak_roots'), gameId('rs:willow_roots'), gameId('rs:maple_roots'), gameId('rs:yew_roots')],
    output: gameId('rs:crossbow_string'),
    experience: 15,
    requiredLevel: 10,
};
const sinewCbowString: Spinnable = {
    input: gameId('rs:sinew'),
    output: gameId('rs:crossbow_string'),
    experience: 15,
    requiredLevel: 10,
};
const magicAmuletString: Spinnable = {
    input: gameId('rs:magic_roots'),
    output: gameId('rs:magic_string'),
    experience: 30,
    requiredLevel: 19,
};
const widgetButtonIds: Map<number, SpinnableButton> = new Map<number, SpinnableButton>([
    [100, { shouldTakeInput: false, count: 1, spinnable: ballOfWool }],
    [99, { shouldTakeInput: false, count: 5, spinnable: ballOfWool }],
    [98, { shouldTakeInput: false, count: 10, spinnable: ballOfWool }],
    [97, { shouldTakeInput: true, count: 0, spinnable: ballOfWool }],
    [95, { shouldTakeInput: false, count: 1, spinnable: bowString }],
    [94, { shouldTakeInput: false, count: 5, spinnable: bowString }],
    [93, { shouldTakeInput: false, count: 10, spinnable: bowString }],
    [91, { shouldTakeInput: true, count: 0, spinnable: bowString }],
    [107, { shouldTakeInput: false, count: 1, spinnable: magicAmuletString }],
    [106, { shouldTakeInput: false, count: 5, spinnable: magicAmuletString }],
    [105, { shouldTakeInput: false, count: 10, spinnable: magicAmuletString }],
    [104, { shouldTakeInput: true, count: 0, spinnable: magicAmuletString }],
    [121, { shouldTakeInput: false, count: 1, spinnable: rootsCbowString }],
    [120, { shouldTakeInput: false, count: 5, spinnable: rootsCbowString }],
    [119, { shouldTakeInput: false, count: 10, spinnable: rootsCbowString }],
    [118, { shouldTakeInput: true, count: 0, spinnable: rootsCbowString }],
    [114, { shouldTakeInput: false, count: 1, spinnable: sinewCbowString }],
    [113, { shouldTakeInput: false, count: 5, spinnable: sinewCbowString }],
    [112, { shouldTakeInput: false, count: 10, spinnable: sinewCbowString }],
    [111, { shouldTakeInput: true, count: 0, spinnable: sinewCbowString }],
]);

/** The wheel each player last sat at: it turns with every item spun (review crafting F1). */
const wheelOf = new WeakMap<Player, LandscapeObject>();
/** The spinning wheel turning: loc animation 466 `spinningwheel` (Lost City's loc_anim; recorded, r227/cap1718). */
const WHEEL_TURNS = 466;

export const openSpinningInterface: objectInteractionActionHandler = details => {
    wheelOf.set(details.player, details.object);
    details.player.interfaceState.openWidget(widgets.whatWouldYouLikeToSpin, {
        slot: 'screen',
    });
};

function processSpin(player: Player, spinnable: Spinnable): boolean {
    const inputs = Array.isArray(spinnable.input) ? spinnable.input : [spinnable.input];

    // Use the first input the player actually holds
    const currentItem = inputs.find(input => player.hasItemInInventory(input));

    if (currentItem === undefined) {
        const itemName = findItem(inputs[0])?.name || '';
        player.sendMessage(`You don't have any ${itemName.toLowerCase()}.`);
        return false;
    }

    // Only award the output once the input has actually been consumed
    if (player.removeFirstItem(currentItem) === -1) {
        return false;
    }

    player.giveItem(spinnable.output);
    player.skills.addExp(Skill.CRAFTING, spinnable.experience);

    return true;
}
async function spinProduct(player: Player, spinnable: Spinnable, count: number): Promise<void> {
    // Early exit if count is 0
    if (count <= 0) {
        return;
    }

    try {
        for (let i = 0; i < count; i++) {
            // Queue as WEAK task
            await player.tickQueue.requestTicks({
                ticks: i === 0 ? 0 : 3, // First action immediate, then 3 tick spacing
                type: QueueType.WEAK,
            });

            // The player's animation, the wheel's own turning and the sound, each time
            player.playAnimation(animationIds.spinSpinningWheel);
            const wheel = wheelOf.get(player);
            if (wheel) {
                player.instance.animateGameObject(wheel, WHEEL_TURNS);
            }
            player.playSound(soundIds.spinWool);

            // Process the spin
            if (!processSpin(player, spinnable)) {
                break;
            }
        }
    } catch {
        // Walking off or anything else just stops it, with nothing said (Lost City, OSRS)
    }
}

export const buttonClicked: buttonActionHandler = async details => {
    // Check if player might be spawning widget clientside
    if (!details.player.interfaceState.findWidget(459)) {
        return;
    }

    const product = widgetButtonIds.get(details.buttonId);
    if (!product) {
        logger.error(`Unhandled button id ${details.buttonId} for buttonClicked in spinning wheel.`);
        return;
    }

    // Close the widget as it is no longer needed
    details.player.interfaceState.closeAllSlots();

    // Check crafting level requirement
    if (!details.player.skills.hasLevel(Skill.CRAFTING, product.spinnable.requiredLevel)) {
        const outputName = findItem(product.spinnable.output)?.name || '';
        details.player.sendMessage(
            `You need a crafting level of ${product.spinnable.requiredLevel} to craft ${outputName.toLowerCase()}.`,
            true,
        );
        return;
    }

    if (!product.shouldTakeInput) {
        // Start spinning with predefined count using WEAK queue
        await spinProduct(details.player, product.spinnable, product.count);
    } else {
        // Handle "Make X" option
        try {
            const amount = await new Promise<number>((resolve, reject) => {
                const numericInputSub = details.player.numericInputEvent.subscribe(number => {
                    numericInputSub.unsubscribe();
                    resolve(number);
                });

                details.player.interrupted$.pipe(take(1)).subscribe(() => {
                    numericInputSub.unsubscribe();
                    reject('Action cancelled');
                });

                details.player.outgoingPackets.showNumberInputDialogue();
            });

            await spinProduct(details.player, product.spinnable, amount);
        } catch {
            // The amount not given: nothing is spun and nothing said
        }
    }
};

export default (<ContentPlugin>{
    pluginId: 'rs:spinning_wheel',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: WHEELS,
            options: ['spin'],
            handler: openSpinningInterface,
            walkTo: true,
        },
        {
            type: 'button',
            widgetId: widgets.whatWouldYouLikeToSpin,
            buttonIds: Array.from(widgetButtonIds.keys()),
            handler: buttonClicked,
        },
    ],
});
