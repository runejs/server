import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction, NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { Mood } from '@plugins/quests/mesanim';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import * as data from '../../../../data/config/shopkeepers.json';

/**
 * The shops of the world (data/config/shops/lost-city-377.json): Trade on a shopkeeper opens their shop, and the
 * general stores' keepers and assistants ask whether they can help. Shopkeepers
 * whose own plugin answers Trade are not in the list.
 */

const keepers = data.keepers as Record<string, string>;

export const openShopOf = (player: Player, npc: Npc): void => {
    shopFor(player, keepers[npc.key])?.open(player);
};

/** Keepers of more than one shop, or whose option is not the plain Trade: the shop each option opens, by keeper. */
const shopsByOption = data.shopsByOption as unknown as Record<string, Record<string, string> | undefined>;
const otherOptions = Object.entries(data.shopsByOption).filter(([key]) => !key.startsWith('___'));

/** What a shop is called at a counter that shares another's stock, by keeper (Lost City's shop_title). */
const titles = data.titles as Record<string, string | undefined>;

/** Keepers who serve across a bar, and from how many tiles away. */
export const reachOf = (keeper: string): number | undefined =>
    (data.reach as Record<string, number | string>)[keeper] as number | undefined;

/** The NPC as this player sees it: some take their form from how far a quest has come. */
const keyShown = (player: Player, npc: Npc): string => player.getMorphedNpcDetails(npc)?.key ?? npc.key;

/** Keepers who sell to nobody before a quest is done, or without an item it gives, and what they show or say instead. */
const questFirst = data.questFirst as unknown as Record<
    string,
    { quest: string; item?: string; message?: string; says?: string; shutWithoutIt?: boolean } | undefined
>;

/** The keeper's refusal, if the player has yet to earn their custom. A quest not on the server yet keeps nobody out (MF-37), but where said. */
const refusal = (player: Player, keeper: string) => {
    const wants = questFirst[keeper];
    if (!wants) {
        return undefined;
    }
    if (findQuest(wants.quest) === null) {
        return wants.shutWithoutIt ? wants : undefined;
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
        const { says } = refused;
        await dialogue([player, { npc, key: 'keeper' }], [keeper => [Mood.neutral, says]]);
    }
    if (refused) {
        return;
    }
    const owner = stallOwners[keeper];
    if (owner && (await stallOwnerCatchesThief(player, npc, owner))) {
        return;
    }
    shopFor(player, shopsByOption[keeper]?.[option] ?? keepers[keeper])?.open(player, titles[keeper]);
};

/**
 * "Can I help you at all?", and the shop at once on a yes: the OSRS wiki's transcripts of the general stores' keepers and
 * assistants. Port Khazard's alone answers "Take a look." first. The moods are Lost City's generalshop.rs2's.
 */
const canIHelp =
    (mood: (typeof Mood)[keyof typeof Mood], { yes = `Yes please. What are you selling?`, takeALook = false } = {}) =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        let wantsToTrade = false;
        const opens = execute(() => {
            wantsToTrade = true;
        });
        await dialogue(
            [player, { npc, key: 'keeper' }],
            [
                keeper => [mood, `Can I help you at all?`],
                options => [
                    yes,
                    takeALook ? [player => [Mood.quiz, yes], keeper => [mood, `Take a look.`], opens] : [opens],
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
        {
            type: 'npc_interaction',
            npcs: Object.keys(keepers).filter(keeper => reachOf(keeper) === undefined),
            options: 'trade',
            walkTo: true,
            handler: trade,
        },
        ...Object.keys(keepers)
            .filter(keeper => reachOf(keeper) !== undefined)
            .map(
                (keeper): NpcInteractionActionHook => ({
                    type: 'npc_interaction',
                    npcs: keeper,
                    options: 'trade',
                    walkTo: true,
                    approachRange: reachOf(keeper),
                    handler: trade,
                }),
            ),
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
        talk(['rs:shop_keeper:555'], canIHelp(Mood.neutral, { takeALook: true })),
        talk(['rs:dwarf:582'], canIHelp(Mood.neutral, { yes: `Yes please, what are you selling?` })),
    ],
} as ContentPlugin;
