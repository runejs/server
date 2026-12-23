import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Choices that other content adds to an NPC's ordinary talk: a quest that has one question more for ten barkeepers offers it here,
 * and each barkeeper's own talk shows it among its own, knowing nothing of the quest. The talk decides where in its menu they stand.
 */
export interface ExtraChoice {
    label: string;
    /** What choosing it leads to, once the menu has closed: a talk of its own as a rule. */
    chosen: () => unknown;
}

type Offer = (player: Player, npc: Npc) => ExtraChoice | undefined;

const offers = new Map<string, { npcs: string[]; offer: Offer }>();

/** Offers a choice at these NPCs, to the players `offer` gives one for. `id` names the offer: offered again, it takes its own place. */
export const offerChoice = (id: string, npcs: string[], offer: Offer): void => {
    offers.set(id, { npcs, offer });
};

/** The choices offered to this player at this NPC: `options` for the menu, and `follow` for after the talk, which plays the one chosen. */
export const extraChoices = (player: Player, npc: Npc) => {
    let chosen: ExtraChoice | undefined;
    const given = [...offers.values()].flatMap(({ npcs, offer }) => (npcs.includes(npc.key) ? (offer(player, npc) ?? []) : []));
    return {
        options: given.flatMap((choice): [string, DialogueTree] => [choice.label, [execute(() => (chosen = choice))]]),
        follow: async (): Promise<void> => {
            await chosen?.chosen();
        },
    };
};
