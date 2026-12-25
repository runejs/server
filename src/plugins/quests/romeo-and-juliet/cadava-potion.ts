import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { fadeIn, fadeOut, setDarkness } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CADAVA_POTION } from './stages';

/** The Apothecary's room, inside its walls in the 435 map. */
const SHOP = { minX: 3192, maxX: 3198, minY: 3402, maxY: 3406 };

/**
 * How the player passes out: a recording's (OSRS, revision 240), as the TSPS project wrote it down (docs/f2p-varrock-parity.md and
 * RomeoAndJuliet.Quest.js at d9d9433). Ticks are from the box's closing.
 *
 * UNVERIFIED (CQ-28): that it was so in 2006. A film of the drink would settle it.
 */
const EMPTY_VIAL = 'rs:vial';
const DRINK = { at: 2, animation: 829 };
const SWAY = { at: 4, amplitude: 20, frequency: 2 };
const FALL = { at: 7, animation: 836 };
const DARK_AT = 13;
const LIGHT_AT = 18;
const HE_SPEAKS_AT = 20;

const inShop = ({ position: { x, y, level } }: Player | Npc): boolean =>
    level === 0 && x >= SHOP.minX && x <= SHOP.maxX && y >= SHOP.minY && y <= SHOP.maxY;

const apothecaryAt = (player: Player): Npc | undefined =>
    activeWorld.findNpcsByKey('rs:apothecary', player.instance.instanceId).find(npc => npc.exists);

const passOut = async (player: Player, apothecary: Npc): Promise<void> => {
    const drunk = await dialogue(
        [player],
        [item => [CADAVA_POTION, `In defiance of Father Lawrence's warnings, you drink the entire contents of the potion.`]],
    );
    if (!drunk) {
        return;
    }
    let dark = false;
    const wait = (from: number, to: number) => player.delayManager.scriptDelay(to - from - 1);
    await wait(0, DRINK.at);
    const slot = player.removeFirstItem(CADAVA_POTION);
    if (slot === -1) {
        return;
    }
    player.inventory.set(slot, { itemId: gameId(EMPTY_VIAL), amount: 1 });
    player.playAnimation(DRINK.animation);
    try {
        await wait(DRINK.at, SWAY.at);
        player.camera.shake('yaw', 0, SWAY.amplitude, SWAY.frequency);
        await wait(SWAY.at, FALL.at);
        player.playAnimation(FALL.animation);
        await dialogue([player], [player => [Mood.neutral, `Urk!`]], { held: true });
        player.overhead(`Urk!`);
        await wait(FALL.at, DARK_AT);
        player.sendMessage(`Oh dear...you are nearly dead.`);
        dark = true;
        void fadeOut(player);
        await wait(DARK_AT, LIGHT_AT);
        player.stopAnimation();
        dark = false;
        void fadeIn(player);
        await dialogue([player], [text => `Some time later.....`], { held: true });
        await wait(LIGHT_AT, HE_SPEAKS_AT);
    } finally {
        player.camera.reset();
        if (dark) {
            setDarkness(player, 0);
        }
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

/** Jagex's own break stands inside the last line, which leaves "to" alone: aY_iTO5mqSo (26 February 2013), 11:05. */
export const lookAtCadavaPotion: itemInteractionActionHandler = ({ player }) => {
    dialogue(
        [player],
        [
            item => [
                CADAVA_POTION,
                `This looks very colourful, but you remember what Father Lawrence told you about it, probably best not to\ndrink it.`,
            ],
        ],
    );
};
