import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findShop } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { openPinSettings } from '@plugins/objects/bank/bank-pin-screens';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The people of the Rogues' Den's lobby: Martin Thwait, who trades only with the able, and Emerald Benedict, who banks. Their
 * words are the OSRS wiki's transcripts, without what came after 2006 (the cape's perk, the Grand Exchange, bank space); no
 * face is given for any, so all are neutral. Emerald's Bank option is the bank plugin's.
 *
 * Brian O'Richard speaks here only to stop those who try his maze's doorway unasked; his own talk belongs to the maze, which
 * is not built.
 */
const MARTIN = 'rs:martin_thwait';
const EMERALD = 'rs:emerald_benedict';
const BRIAN = 'rs:brian_o_richard';
const MAZE_DOORWAY = 'rs:object/7256';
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
    findShop(SHOP)?.open(player);
};

// UNVERIFIED (MF-42): his words about the cape are 2009scape's; OSRS's are about its later perk. A video of late 2006 or 2007
// would settle them.
const sellCape = async (player: Player, npc: Npc): Promise<void> => {
    const participants = [player, { npc, key: 'martin' }];
    if (!hasRoomForSkillcape(player)) {
        await dialogue(participants, [player => [Mood.neutral, `Sorry, I don't seem to have enough inventory space.`]]);
        return;
    }
    if (!canAffordSkillcape(player)) {
        await dialogue(participants, [player => [Mood.neutral, `Sorry, I don't seem to have enough coins with me at this time.`]]);
        return;
    }
    sellSkillcape(player, 'thieving', 'rs:thieving_hood');
    await dialogue(participants, [martin => [Mood.neutral, `There you go! Enjoy.`]]);
};

const talkToMartin: npcInteractionActionHandler = async ({ player, npc }) => {
    let next: 'shop' | 'cape' | null = null;
    await dialogue(
        [player, { npc, key: 'martin' }],
        [
            martin => [
                Mood.neutral,
                `You know it's sometimes funny how things work out, I lose some gold but find an item, or I lose an item and find some gold... no-one ever knows what's gone where ya know.`,
            ],
            options => [
                `Yeah I know what you mean, found anything recently?`,
                [player => [Mood.neutral, `Yeah I know what you mean, found anything recently?`], execute(() => (next = 'shop'))],
                `Okay... I'll be going now.`,
                [player => [Mood.neutral, `Okay... I'll be going now.`]],
                ...(isMaster(player, 'thieving')
                    ? [
                          `Can you tell me about your skillcape?`,
                          [
                              player => [Mood.neutral, `Can you tell me about your skillcape?`],
                              martin => [
                                  Mood.neutral,
                                  `Sure, this is a Skillcape of Thieving. It shows my stature as a master thief! It has all sorts of uses, if you have a level of 99 Thieving I'll sell you one.`,
                              ],
                              options => [
                                  `Yes, please.`,
                                  [player => [Mood.neutral, `Yes, please.`], execute(() => (next = 'cape'))],
                                  `No, thanks.`,
                                  [],
                              ],
                          ],
                      ]
                    : []),
            ],
        ],
    );
    if (next === 'shop') {
        await openShop(player, npc);
    } else if (next === 'cape') {
        await sellCape(player, npc);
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

/** Until the maze is built nobody has been let into it, so Brian stops everyone. */
const tryMaze: objectInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player, { npc: BRIAN, key: 'brian' }],
        [
            brian => [
                Mood.neutral,
                `And where do you think you're going? A little too eager I think. Come and talk to me before you go wandering around in there.`,
            ],
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rogues_den_people',
    hooks: [
        { type: 'npc_interaction', npcs: MARTIN, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkToMartin },
        { type: 'npc_interaction', npcs: MARTIN, options: 'trade', walkTo: true, handler: ({ player, npc }) => openShop(player, npc) },
        { type: 'npc_interaction', npcs: EMERALD, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkToEmerald },
        { type: 'object_interaction', objectIds: MAZE_DOORWAY, options: 'open', walkTo: true, handler: tryMaze },
    ],
};

export default plugin;
