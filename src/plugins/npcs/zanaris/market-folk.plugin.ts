import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { crossTo } from '@plugins/quests/lost-city/way-to-zanaris';
import { Mood } from '@plugins/quests/mesanim';
import { walkOverTo } from '@plugins/skills/agility/obstacles';

/**
 * Zanaris' market: the fairy by the ring that leads out to Al Kharid and not back, and Lunderwin, who buys cabbages. Lost City 377's
 * ladder_fairy.rs2 and lunderwin.rs2, which the OSRS wiki's transcripts agree with (Fairy (Zanaris market) rev 15345126, Lunderwin 14301249);
 * the ring in the place of 377's ladder is our cache's, and the fairy's words for it OSRS's. Where it comes out is Lost City's too.
 */
const RING_FAIRY = 'rs:fairy:567';
const RING = 'rs:object/12003';
const THE_RING = new Position(2486, 4471, 0);
const AL_KHARID = new Position(3260, 3171, 0);
const CABBAGE = 'rs:cabbage';
const PAID = 100;

const askToLeave = async (player: Player): Promise<void> => {
    let leaves = false;
    await dialogue(
        [player, { npc: RING_FAIRY, key: 'fairy' }],
        [
            fairy => [
                Mood.neutral,
                `This fairy ring will take you out of Zanaris. It leads to the place known as Al Kharid in your realm. Once passed you can not return this way.`,
            ],
            fairy => [Mood.neutral, `Before leaving make sure that you have fully sampled the delights of our marketplace.`],
            options => [
                `I think I'll stay down here a bit longer.`,
                [player => [Mood.neutral, `I think I'll stay down here a bit longer.`], fairy => [Mood.neutral, `As you wish.`]],
                `Yes, I'm ready to leave.`,
                [player => [Mood.neutral, `Yes, I'm ready to leave.`], execute(() => (leaves = true))],
            ],
        ],
    );
    if (leaves) {
        await walkOverTo(player, THE_RING);
        await crossTo(player, AL_KHARID);
    }
};

const talkToLunderwin = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const participants = [player, { npc, key: 'lunderwin' }];
    let sells = false;
    const answer: DialogueTree = player.inventory.has(CABBAGE)
        ? [
              options => [
                  `Yes, I will sell you all my cabbages.`,
                  [player => [Mood.neutral, `Yes, I'll sell you all my cabbages.`], execute(() => (sells = true))],
                  `No, I will keep my cabbbages.`,
                  [player => [Mood.neutral, `No, I will keep my cabbbages.`]],
              ],
          ]
        : [player => [Mood.sad, `Alas, I have no cabbages either...`], lunderwin => [Mood.sad, `Pity be that, I want badly do.`]];
    await dialogue(participants, [
        lunderwin => [
            Mood.neutral,
            `Buying cabbage am I, not have such thing where I from. Will pay money much handsome for wondrous object, cabbage you called.`,
        ],
        lunderwin => [Mood.neutral, `Say I 100 gold coins each fair price to be giving yes?`],
        ...answer,
    ]);
    if (!sells) {
        return;
    }
    while (player.inventory.has(CABBAGE)) {
        player.sendMessage('You sell a cabbage.');
        try {
            await player.delayManager.scriptDelay(0);
        } catch {
            return;
        }
        if (player.removeFirstItem(CABBAGE) === -1) {
            break;
        }
        giveOrDrop(player, { itemId: gameId('rs:coins'), amount: PAID });
    }
    await dialogue(participants, [lunderwin => [Mood.neutral, `Business good doing with you! Please, again come, buying always.`]]);
};

export default {
    pluginId: 'rs:zanaris_market_folk',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: RING_FAIRY,
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: ({ player }) => askToLeave(player),
        },
        { type: 'object_interaction', objectIds: RING, options: 'use', walkTo: true, handler: ({ player }) => askToLeave(player) },
        {
            type: 'npc_interaction',
            npcs: 'rs:lunderwin',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talkToLunderwin,
        },
    ],
} satisfies ContentPlugin;
