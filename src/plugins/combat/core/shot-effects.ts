import type { ItemDetails } from '@engine/config/item-config';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { MeleeRoll } from './rolls';

/** What ammunition does beside its blow, this once: an enchanted bolt's effect. */
export interface ShotEffect {
    /** Shown on the target and heard by the archer as the shot leaves, if it is not going to miss. */
    graphic: number;
    sound: number;
    /** How many tiles about the target everybody hears it, for one the archer does not hear alone. */
    heardAround?: number;
    /** The target's defence is of no help against it. */
    strikesHome?: boolean;
    /** The roll to shoot with, in place of the plain one. */
    roll?: (plain: MeleeRoll) => MeleeRoll;
    /** The poison severity the shot carries. */
    poison?: number;
    /** As the shot lands, with the damage it dealt. */
    landed?: (damage: number) => void;
}

/** Whether the ammunition does what it can to this target, this time. */
export type ShotEffectRule = (archer: Player, target: Actor) => ShotEffect | undefined;

const rules = new Map<string, ShotEffectRule>();

/** Sets what a kind of ammunition does, by its key, replacing any earlier rule for it (a plugin loaded again). */
export const setShotEffect = (ammunition: string, rule: ShotEffectRule): void => {
    rules.set(ammunition, rule);
};

export const shotEffectOf = (ammunition: ItemDetails, archer: Player, target: Actor): ShotEffect | undefined =>
    rules.get(ammunition.key)?.(archer, target);
