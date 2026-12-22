import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction, NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { findQuest, findShop } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import * as data from '../../../../data/config/shopkeepers.json';

/**
 * The shops of the world (data/config/shops/lost-city-377.json): Trade on a shopkeeper opens their shop, and the
 * general stores' keepers and assistants ask whether they can help (Lost City 377's generalshop.rs2). Shopkeepers
 * whose own plugin answers Trade are not in the list.
 */

const keepers = data.keepers as Record<string, string>;

const openShopOf = (player: Player, npc: Npc): void => {
    findShop(keepers[npc.key])?.open(player);
};

/** Keepers who sell to nobody before a quest is done, and what a player who tries is shown or told. */
const questFirst = data.questFirst as unknown as Record<string, { quest: string; message?: string; says?: string } | undefined>;

/** The keeper's refusal, if the player has yet to do their quest. One that is not on the server yet keeps nobody out (MF-37). */
const refusal = (player: Player, npc: Npc) => {
    const wants = questFirst[npc.key];
    const waits = wants && findQuest(wants.quest) !== null && !questStageReached(questProgressOf(player, wants.quest), 'complete');
    return waits ? wants : undefined;
};

const stallOwners = data.stallOwners as Record<string, string>;

/**
 * Trade opens the keeper's shop, except that a market stall's owner who remembers the player robbing the stall calls
 * the guards instead (Lost City's opnpc3 on each: the silver merchant too, though his Talk-to only scolds), and
 * some sell to nobody before a quest is done.
 */
const trade = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const refused = refusal(player, npc);
    if (refused?.message) {
        player.sendMessage(refused.message);
    } else if (refused?.says) {
        await dialogue([player, { npc, key: 'keeper' }], [keeper => [Mood.neutral, refused.says!]]);
    }
    if (refused) {
        return;
    }
    const owner = stallOwners[npc.key];
    if (owner && (await stallOwnerCatchesThief(player, npc, owner))) {
        return;
    }
    openShopOf(player, npc);
};

/** 2004Scape's generalshop_help: "Can I help you at all?", the shop on a yes. */
const canIHelp =
    (mood: (typeof Mood)[keyof typeof Mood]) =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        let wantsToTrade = false;
        await dialogue(
            [player, { npc, key: 'keeper' }],
            [
                keeper => [mood, `Can I help you at all?`],
                options => [
                    `Yes please. What are you selling?`,
                    [
                        player => [Mood.quiz, `Yes please. What are you selling?`],
                        keeper => [mood, `Take a look.`],
                        execute(() => {
                            wantsToTrade = true;
                        }),
                    ],
                    `No thanks.`,
                    [player => [Mood.neutral, `No thanks.`]],
                ],
            ],
        );
        if (wantsToTrade) {
            openShopOf(player, npc);
        }
    };

const talk = (npcs: string[], handler: (action: NpcInteractionAction) => Promise<void>): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    // After any quest that speaks through the keeper
    priority: -20,
    mayPass: true,
    handler,
});

export default {
    pluginId: 'rs:shops',
    hooks: [
        { type: 'npc_interaction', npcs: Object.keys(keepers), options: 'trade', walkTo: true, handler: trade },
        talk(data.generalStoreTalk.happy, canIHelp(Mood.happy)),
        talk(data.generalStoreTalk.neutral, canIHelp(Mood.neutral)),
    ],
} as ContentPlugin;
