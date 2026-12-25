import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isMaster } from '@plugins/items/capes/skillcape-sale';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { openPinSettings } from '@plugins/objects/bank/bank-pin-screens';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The people of the Rogues' Den's lobby: Martin Thwait, who trades only with the able, and Emerald Benedict, who banks. Their
 * words are the OSRS wiki's transcripts, without what came after 2006 (the talk of the cape and its perk, the Grand Exchange, bank
 * space); no face is given for any, so all are neutral. A master thief finds Martin's cape in his shop. Emerald's Bank option is
 * the bank plugin's.
 * Brian O'Richard is his maze's (minigames/rogues-maze).
 */
const MARTIN = 'rs:martin_thwait';
const EMERALD = 'rs:emerald_benedict';
const SHOP = 'rs:shop/roguesden_shop';
const SHOP_LEVEL = 50;

/** His shop is for those with 50 in both skills, or 99 Thieving; a boost does not count. */
const openShop = async (player: Player, npc: Npc): Promise<void> => {
    const { thieving, agility } = player.skills;
    const wanting = thieving.levelForExp < SHOP_LEVEL ? 'Thieving' : 'Agility';
    if (thieving.levelForExp < SHOP_LEVEL || (agility.levelForExp < SHOP_LEVEL && !isMaster(player, 'thieving'))) {
        await dialogue(
            [player, { npc, key: 'martin' }],
            [
                martin => [
                    Mood.neutral,
                    `Sorry, mate. Train up your ${wanting} skill to at least ${SHOP_LEVEL} and I might be able to help you out.`,
                ],
            ],
        );
        return;
    }
    shopFor(player, SHOP)?.open(player);
};

const talkToMartin: npcInteractionActionHandler = async ({ player, npc }) => {
    let wantsShop = false;
    await dialogue(
        [player, { npc, key: 'martin' }],
        [
            martin => [
                Mood.neutral,
                `You know it's sometimes funny how things work out, I lose some gold but find an item, or I lose an item and find some gold... no-one ever knows what's gone where ya know.`,
            ],
            options => [
                `Yeah I know what you mean, found anything recently?`,
                [player => [Mood.neutral, `Yeah I know what you mean, found anything recently?`], execute(() => (wantsShop = true))],
                `Okay... I'll be going now.`,
                [player => [Mood.neutral, `Okay... I'll be going now.`]],
            ],
        ],
    );
    if (wantsShop) {
        await openShop(player, npc);
    }
};

const talkToEmerald: npcInteractionActionHandler = async ({ player, npc }) => {
    let next: 'bank' | 'pin' | null = null;
    await dialogue(
        [player, { npc, key: 'emerald' }],
        [
            emerald => [Mood.neutral, `Got anything you don't want to lose?`],
            options => [
                `Yes actually, can you help?`,
                [player => [Mood.neutral, `Yes actually, can you help?`], execute(() => (next = 'bank'))],
                `Yes, but can you show me my PIN settings?`,
                [player => [Mood.neutral, `Yes, but can you show me my PIN settings?`], execute(() => (next = 'pin'))],
                `Yes thanks, and I'll keep hold of it too.`,
                [player => [Mood.neutral, `Yes thanks, and I'll keep hold of it too.`]],
            ],
        ],
    );
    if (next === 'bank') {
        openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
    } else if (next === 'pin') {
        openPinSettings(player);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rogues_den_people',
    hooks: [
        { type: 'npc_interaction', npcs: MARTIN, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkToMartin },
        { type: 'npc_interaction', npcs: MARTIN, options: 'trade', walkTo: true, handler: ({ player, npc }) => openShop(player, npc) },
        { type: 'npc_interaction', npcs: EMERALD, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkToEmerald },
    ],
};

export default plugin;
