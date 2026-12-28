import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks, tellInTurn } from '@engine/action/hook/action-hook';
import { stringHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Graphic } from '@engine/world/actor/update-flags';

/**
 * How an attack is delivered. Decides the skill rolled, the reach and the hit delay.
 */
export type CombatType = 'melee' | 'ranged' | 'magic';

/**
 * The equipment bonus an attack rolls against.
 */
export type AttackType = 'stab' | 'slash' | 'crush' | 'ranged' | 'magic';

/**
 * The attack style's stance: what it favours and which skill it trains.
 */
export type Stance = 'accurate' | 'aggressive' | 'defensive' | 'controlled' | 'rapid' | 'longrange' | 'autocast';

/**
 * The points in a roll at which content may adjust the outcome: the attacker's accuracy roll, the defender's
 * defence roll, the maximum hit, and the damage about to be dealt. Between the last two, `beatsDefence` comes with every
 * attack whose roll beat the defender's, one a prayer stops all the same (`stopped`) too: there is nothing to scale at it,
 * but content may do what goes with such a blow (Karil's taint).
 */
export type CombatStage = 'accuracy' | 'defence' | 'maxHit' | 'beatsDefence' | 'damage';

/**
 * Defines a combat modifier hook: content that scales a roll, such as a prayer, a potion effect or a piece of
 * equipment with a set effect, or adds to it. Every matching hook runs; each pushes the multipliers and bonuses it
 * wants applied.
 */
export interface CombatModifierActionHook extends ActionHook<CombatModifierAction, combatModifierActionHandler> {
    // The stage or stages the hook adjusts. Omit for all.
    stages?: CombatStage | CombatStage[];
    // The combat type or types the hook applies to. Omit for all.
    combatTypes?: CombatType | CombatType[];
}

export type combatModifierActionHandler = (action: CombatModifierAction) => void | Promise<void>;

/**
 * A roll in progress. Hooks read the actors and push onto `multipliers` and `bonuses`: the value at the stage becomes
 * floor(value × every multiplier) + every bonus, so a bonus is added after the scaling, as the game adds a flat +1 to a
 * max hit after its percentages (2004scape's garlic against Count Draynor).
 */
export interface CombatModifierAction {
    stage: CombatStage;
    combatType: CombatType;
    attackType: AttackType;
    attacker: Actor;
    defender: Actor;
    multipliers: number[];
    bonuses: number[];
    // The spell cast, by key, when the attack is a spell: content may treat one spell otherwise (only Magic Dart hurts
    // a kurask)
    spell?: string;
    /** Said at `maxHit`: a blow that gets through does all of it, and no less (the right element upon the dagannoth mother). */
    isFullHit?: boolean;
    /**
     * The swing lands whatever the defender rolls and whatever protects them (Verac's set): set by a hook at the
     * accuracy stage, and seen by the later stages of the same swing, so a protection prayer leaves it alone.
     */
    throughDefence?: boolean;
    /**
     * Whatever the roll, the swing does nothing: a protection prayer against an NPC. Set at the accuracy stage; the rolls are
     * made regardless, and a swing through defence is not stopped.
     */
    stopped?: boolean;
    /** Set at the beatsDefence stage: what shows on the defender in place of the blow's own impact. An actor shows one at a time. */
    shows?: Graphic;
}

const combatModifierActionPipe = async (action: CombatModifierAction): Promise<void> => {
    const hooks = getActionHooks<CombatModifierActionHook>('combat_modifier').filter(
        hook =>
            (!hook.stages || stringHookFilter(hook.stages, action.stage)) &&
            (!hook.combatTypes || stringHookFilter(hook.combatTypes, action.combatType)),
    );

    await tellInTurn(hooks, action);
};

/**
 * Combat modifier pipe definition.
 */
export default ['combat_modifier', combatModifierActionPipe] as ActionPipe;
