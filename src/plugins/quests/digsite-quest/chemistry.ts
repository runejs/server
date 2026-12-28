import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setDropRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeExactly } from '@plugins/travel/fare';

/** What moves a wall of bricks, and what comes of dropping it: itexam_chemistry.rs2 and area_digsite.rs2. */
export const Chemical = {
    powder: 'rs:chemical_powder',
    nitrate: 'rs:ammonium_nitrate',
    liquid: 'rs:unidentified_liquid',
    nitroglycerin: 'rs:nitroglycerin',
    charcoal: 'rs:ground_charcoal',
    foul: 'rs:mixed_chemicals',
    fouler: 'rs:mixed_chemicals:706',
    root: 'rs:arcenia_root',
    compound: 'rs:chemical_compound',
} as const;
const HERBLORE = 10;
const XP = 2.5;

interface Mixture {
    of: [string, string];
    gives: string;
    says: string[];
    /** The first asks for nothing. */
    level?: number;
    last?: true;
}
/** UNVERIFIED (MF-200): the line of who is too low for it, which Lost City's author has not seen either. A film or a player's word would settle it. */
const TOO_LOW = `You need a Herblore level of ${HERBLORE} to mix this potion.`;
export const MIXTURES: Mixture[] = [
    {
        of: [Chemical.nitrate, Chemical.nitroglycerin],
        gives: Chemical.foul,
        says: ['You mix the nitrate powder into the liquid.', 'It has produced a foul mixture.'],
    },
    {
        of: [Chemical.charcoal, Chemical.foul],
        gives: Chemical.fouler,
        says: ['You mix the charcoal into the liquid.', 'It has produced an even fouler mixture.'],
        level: HERBLORE,
    },
    {
        of: [Chemical.root, Chemical.fouler],
        gives: Chemical.compound,
        says: ['You mix the root into the mixture.', 'You produce a potentially explosive compound.'],
        level: HERBLORE,
        last: true,
    },
];
/** human_herbing_vial and its sound, for the last alone. */
const MIXES = { movement: 363, sound: 'rs:sound/grind' };

export const mixes = async ({ player, usedItem, usedWithItem }: ItemOnItemAction): Promise<void> => {
    const used = [usedItem, usedWithItem].map(({ itemId }) => findItem(itemId)?.key);
    const mixture = MIXTURES.find(({ of }) => of.every(key => used.includes(key)));
    if (!mixture) {
        return;
    }
    if (mixture.level && player.skills.getLevel('herblore') < mixture.level) {
        player.sendMessage(TOO_LOW);
        return;
    }
    const [one, other] = mixture.of;
    takeExactly(player, [one, 1], [other, 1]);
    giveOrDrop(player, { itemId: gameId(mixture.gives), amount: 1 });
    player.skills.addExp('herblore', XP);
    mixture.says.forEach(line => player.sendMessage(line));
    if (mixture.last) {
        player.playAnimation(MIXES.movement);
        player.playSound(MIXES.sound);
        await dialogue([player], [player => [Mood.happy, `Excellent! This looks just right!`]]);
    }
};

export const grindsCharcoal = ({ player }: ItemOnItemAction): void => {
    takeExactly(player, ['rs:charcoal', 1]);
    giveOrDrop(player, { itemId: gameId(Chemical.charcoal), amount: 1 });
    player.sendMessage('You grind the charcoal to a powder.');
};

/**
 * Let fall, each of them blows up under whoever carried it.
 *
 * UNVERIFIED (MF-200): how much each hurts, which is Lost City's, as is the shaking; tip.it of August 2006 has no more than that the compound "WILL kill you, or
 * at least hit you hard". A film would settle it.
 */
export const BLASTS: Record<string, { hurts: number; line: string; cry: string }> = {
    [Chemical.liquid]: { hurts: 25, line: 'You were injured by the burning liquid.', cry: 'Ow! The liquid exploded!' },
    [Chemical.nitroglycerin]: { hurts: 35, line: 'You were injured by the burning liquid.', cry: 'Ow! The nitroglycerin exploded!' },
    [Chemical.foul]: { hurts: 45, line: 'You were quite badly injured by the burning liquid.', cry: 'Ow! The chemicals exploded!' },
    [Chemical.fouler]: { hurts: 55, line: 'You were badly injured by the burning liquid.', cry: 'Ow! The mixture exploded!' },
    [Chemical.compound]: { hurts: 65, line: 'You were very badly injured by the burning liquid.', cry: 'Ow! That really hurt!' },
};
const PUTS_DOWN = 827;
const VIAL_BURSTS = 'rs:sound/exploding_vial';
export const BANG = 'rs:sound/explosion';
const SHAKE = [0, 5, 0, 0] as const;

const blowsUp = async (player: Player, { hurts, line, cry }: (typeof BLASTS)[string]): Promise<void> => {
    player.playAnimation(PUTS_DOWN);
    player.playSound(VIAL_BURSTS);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.playSound(BANG);
    player.outgoingPackets.shakeCamera(...SHAKE);
    const isThere = await waitsThere(player, 3);
    if (activeWorld.playerOnline(player)) {
        player.outgoingPackets.resetCamera();
    }
    if (isThere) {
        dealDamage(player, { damage: hurts, atOnce: true });
        player.sendMessage(line);
        player.forceChat(cry);
    }
};

export const explodesWhenDropped = (): void =>
    setDropRule('digsite-chemicals', (player, item, slot) => {
        const blast = BLASTS[findItem(item.itemId)?.key ?? ''];
        if (!blast) {
            return false;
        }
        player.removeItem(slot);
        void blowsUp(player, blast);
        return true;
    });
