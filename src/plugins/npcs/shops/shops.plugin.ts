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

/** Keepers of more than one shop, or whose option is not the plain Trade: the shop each option opens, by keeper. */
const shopsByOption = data.shopsByOption as unknown as Record<string, Record<string, string> | undefined>;
const otherOptions = Object.entries(data.shopsByOption).filter(([key]) => !key.startsWith('___'));

/** What a shop is called at a counter that shares another's stock, by keeper (Lost City's shop_title). */
const titles = data.titles as Record<string, string | undefined>;

/** The NPC as this player sees it: some take their form from how far a quest has come. */
const keyShown = (player: Player, npc: Npc): string => player.getMorphedNpcDetails(npc)?.key ?? npc.key;

/** Keepers who sell to nobody before a quest is done, or without an item it gives, and what they show or say instead. */
const questFirst = data.questFirst as unknown as Record<
    string,
    { quest: string; item?: string; message?: string; says?: string } | undefined
>;

/** The keeper's refusal, if the player has yet to earn their custom. A quest not on the server yet keeps nobody out (MF-37). */
const refusal = (player: Player, keeper: string) => {
    const wants = questFirst[keeper];
    if (!wants || findQuest(wants.quest) === null) {
        return undefined;
    }
    const earned = wants.item ? player.inventory.has(wants.item) : questStageReached(questProgressOf(player, wants.quest), 'complete');
    return earned ? undefined : wants;
};

const stallOwners = data.stallOwners as Record<string, string>;

/**
 * Trade opens the keeper's shop, except that a market stall's owner who remembers the player robbing the stall calls
 * the guards instead (Lost City's opnpc3 on each: the silver merchant too, though his Talk-to only scolds), and
 * some sell to nobody before a quest is done.
 */
const trade = async ({ player, npc, option }: NpcInteractionAction): Promise<void> => {
    const keeper = keyShown(player, npc);
    const refused = refusal(player, keeper);
    if (refused?.message) {
        player.sendMessage(refused.message);
    } else if (refused?.says) {
        await dialogue([player, { npc, key: 'keeper' }], [keeper => [Mood.neutral, refused.says!]]);
    }
    if (refused) {
        return;
    }
    const owner = stallOwners[keeper];
    if (owner && (await stallOwnerCatchesThief(player, npc, owner))) {
        return;
    }
    findShop(shopsByOption[keeper]?.[option] ?? keepers[keeper])?.open(player, titles[keeper]);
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
        ...otherOptions.map(
            ([npcs, options]): NpcInteractionActionHook => ({
                type: 'npc_interaction',
                npcs,
                options: Object.keys(options),
                walkTo: true,
                handler: trade,
            }),
        ),
        talk(data.generalStoreTalk.happy, canIHelp(Mood.happy)),
        talk(data.generalStoreTalk.neutral, canIHelp(Mood.neutral)),
    ],
} as ContentPlugin;
