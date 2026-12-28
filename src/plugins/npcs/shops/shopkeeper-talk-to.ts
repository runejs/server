import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import * as data from '../../../../data/config/shopkeepers.json';

type Keeper =
    | keyof typeof data.keepers
    | Exclude<keyof typeof data.shopsByOption, '___source'>
    | Exclude<keyof typeof data.byTalk, '___source'>;
/** The shop a keeper's talk opens: their only one, or the first of several. */
const shopOf = (keeper: Keeper): string => {
    const only: Record<string, string> = { ...data.keepers, ...data.byTalk };
    const several = data.shopsByOption as unknown as Record<string, Record<string, string> | undefined>;
    return only[keeper] ?? Object.values(several[keeper]!)[0];
};

/**
 * A shopkeeper's Talk-to, from what is said: the NPC speaks as `keeper`, and the `shop` step opens the shop they keep
 * (data/config/shopkeepers.json) once the talk is over. One whose stall the player has robbed calls the guards instead.
 */
export const shopkeeperTalk = (
    npcs: Keeper,
    /** `opens` is for whatever else of theirs a talk may lead to: a window opened once it is over, as the shop is. */
    talk: (shop: DialogueTree, player: Player, npc: Npc, opens: (window: () => void) => DialogueTree) => DialogueTree,
): NpcInteractionActionHook & { type: 'npc_interaction' } => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    approachRange: (data.reach as Record<string, unknown>)[npcs] as number | undefined,
    // A quest that speaks through the keeper answers alone
    priority: -20,
    mayPass: true,
    handler: async ({ player, npc }) => {
        if (await stallOwnerCatchesThief(player, npc)) {
            return;
        }
        let next: (() => void) | undefined;
        const opens = (window: () => void): DialogueTree => [execute(() => (next = window))];
        const shop = opens(() => findShop(shopOf(npcs))?.open(player));
        await dialogue([player, { npc, key: 'keeper' }], talk(shop, player, npc, opens));
        next?.();
    },
});
