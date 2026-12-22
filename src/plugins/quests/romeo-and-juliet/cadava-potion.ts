import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CADAVA_POTION } from './stages';

/** The Apothecary's room, inside its walls in the 435 map. */
const SHOP = { minX: 3192, maxX: 3198, minY: 3402, maxY: 3406 };

/** Jagex's human_drink_from_vial_cadava, which Juliet drinks with too. */
const DRINK_ANIMATION = 3284;
/** From the drink to "Urk!", as long as Juliet takes on her balcony. */
const URK_AFTER_TICKS = 2;
// UNVERIFIED (CQ-28): how hard the screen sways, and that it does so until he speaks. The OSRS transcript only says it
// "starts swaying"; these are a keg of beer's numbers (Lost City 289's cam_shake). A video of the drink would settle it.
const SWAY = { amplitude: 20, frequency: 2 };

const inShop = ({ position: { x, y, level } }: Player | Npc): boolean =>
    level === 0 && x >= SHOP.minX && x <= SHOP.maxX && y >= SHOP.minY && y <= SHOP.maxY;

const apothecaryAt = (player: Player): Npc | undefined =>
    activeWorld.findNpcsByKey('rs:apothecary', player.instance.instanceId).find(npc => npc.exists);

const passOut = async (player: Player, apothecary: Npc): Promise<void> => {
    const drunk = await dialogue(
        [player],
        [item => [CADAVA_POTION, `In defiance of Father Lawrence's warnings, you drink the entire contents of the potion.`]],
    );
    if (!drunk || player.removeFirstItem(CADAVA_POTION) === -1) {
        return;
    }
    player.camera.shake('yaw', 0, SWAY.amplitude, SWAY.frequency);
    try {
        player.playAnimation(DRINK_ANIMATION);
        await player.delayManager.applyDelay(URK_AFTER_TICKS);
        player.overhead(`Urk!`);
        player.sendMessage(`Oh dear...you are nearly dead.`);
        await dialogue([player], [text => `Some time later.....`]);
    } finally {
        player.camera.shake('yaw', 0, 0, 0);
    }
    await dialogue(
        [player, { npc: apothecary, key: 'apothecary' }],
        [
            apothecary => [
                Mood.neutral,
                `Blimey... you've been out for hours! Are you ok? People were tripping over you as they walked into the shop.`,
            ],
        ],
    );
};

/**
 * The potion is for Juliet, not for drinking: outside the Apothecary's the player does not dare, and inside they may
 * (the OSRS transcript's two branches; the boxes beside the potion as 2009scape's CadavaPotionListener shows them).
 */
export const drinkCadavaPotion: itemInteractionActionHandler = async ({ player }) => {
    const apothecary = apothecaryAt(player);
    if (!inShop(player) || !apothecary) {
        await dialogue(
            [player],
            [
                item => [
                    CADAVA_POTION,
                    `You dare not drink this outside of the apothecary's establishment. At least there the apothecary may be able to help you if you need assistance.`,
                ],
            ],
        );
        return;
    }
    let drinks = false;
    await dialogue(
        [player],
        [
            options =>
                titled(`Are you sure you wish to drink this Cadava Potion?`, [
                    `Yes, I'll drink it all down.`,
                    [execute(() => (drinks = true))],
                    `No, I'm having second thoughts now.`,
                    [execute(() => player.sendMessage(`You decide against drinking the potion.`))],
                ]),
        ],
    );
    if (drinks) {
        await passOut(player, apothecary);
    }
};

export const lookAtCadavaPotion: itemInteractionActionHandler = ({ player }) => {
    dialogue(
        [player],
        [
            item => [
                CADAVA_POTION,
                `This looks very colourful, but you remember what Father Lawrence told you about it, probably best not to drink it.`,
            ],
        ],
    );
};
