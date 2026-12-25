import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { type NpcInteractionAction, PASS } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { box, take } from '@plugins/skills/cooking/by-hand';
import { BOX, dropLate, isLate, watchClock } from './clock';
import { CUSTOMERS, customerOf } from './customers';
import { orderedOf, phraseOf } from './menu';
import { creditsLine, creditsOf, endOrder, minutesLeft, orderOf } from './orders';
import { COINS, tipFor } from './tips';
import { tokenAwaits } from './token';

/**
 * Aluft Aloft's food deliveries of 7 August 2006: the order brought to its customer, for a tip, credits towards food of one's own
 * and the dish's Cooking XP once more, and the delivery box that knows whose it is. On film on 14 July 2007 (YouTube fi-4akB9dW8:
 * the box, a vegetable batta and a worm hole to Captain Klemfoodle, crunchies to Ambassador Gimblewap) and 11 August 2008
 * (YOT-7UWy57M); the rest Jagex's manual of 2006 (article 2745) and the OSRS wiki's transcripts of each customer.
 */
// UNVERIFIED (MT-50): the faces; the box over an easy customer's coins, which no source shows; and that `aluft_player_handing_over`
// (4540) is the reach of the arm on film as the first box opens. A recording of an easy and a hard delivery would settle them.
const HANDS_OVER = 4540;
const FOR_THE_TIP = `You must have had to travel a long way to get this to me, let's see if I've got something I can give you as an extra tip...`;

const handOver = async ({ player, npc }: NpcInteractionAction): Promise<unknown> => {
    const order = orderOf(player);
    const customer = customerOf(npc.key);
    if (!order || !customer || order.customer !== customer.npc || !player.inventory.has(BOX)) {
        return PASS;
    }
    if (isLate(order)) {
        return dropLate(player);
    }
    const ordered = orderedOf(order.dish);
    if (!player.inventory.has(ordered.dish)) {
        return box(
            player,
            player.inventory.has(ordered.premade)
                ? "Premade dishes will not do I'm afraid. Only hand made Gnome Cuisine is good enough for customers of Aluft Aloft."
                : `Although you have found your customer you don't appear to have brought the correct food with you! You need ${phraseOf(ordered)}!`,
        );
    }
    take(player, [ordered.dish, BOX]);
    endOrder(player, true);
    player.skills.addExp(Skill.COOKING, ordered.experience);
    player.playAnimation(HANDS_OVER);

    const tip = order.kind === 'easy' ? COINS : tipFor(customer, random());
    let owed = true;
    const giveTip = () => {
        if (owed) {
            owed = false;
            giveOrDrop(player, { itemId: gameId(tip.item), amount: randomBetween(...tip.amount) });
        }
    };
    const thanks: DialogueTree = [
        text => `You hand over your delivery of ${phraseOf(ordered)} to ${customer.to ?? customer.name}`,
        customer_ => [Mood.happy, customer.thanks],
        ...(order.kind === 'hard' ? [customer_ => [Mood.happy, tip.says ?? FOR_THE_TIP]] : []),
        execute(giveTip),
        item => [gameId(tip.item), `You are given ${tip.given} as a tip.`],
        text => creditsLine(creditsOf(player)),
        ...(tokenAwaits(player) ? [text => `Don't forget to pick up your free delivery token from Aluft Gianne jnr.`] : []),
    ];
    try {
        await dialogue([player, { npc, key: 'customer_' }], thanks);
    } finally {
        // A talk walked away from costs nobody their tip
        giveTip();
    }
};

const checkBox = async ({ player, itemSlot }: ItemInteractionAction): Promise<void> => {
    const order = orderOf(player);
    const customer = order && customerOf(order.customer);
    if (!order || !customer) {
        player.inventory.remove(itemSlot);
        await box(player, `You are not currently playing the game, so you don't need this box!`);
        return;
    }
    if (isLate(order)) {
        await dropLate(player);
        return;
    }
    const minutes = minutesLeft(order.until);
    await dialogue(
        [player],
        [
            text =>
                [
                    `Your current customer is: ${customer.name}`,
                    `Your current order is: ${phraseOf(orderedOf(order.dish))}`,
                    `You have about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} to make your delivery.`,
                ].join('\n'),
            options =>
                titled('Do you want details of where to find your customer?', ['Yes.', [text => customer.hint], 'No.', [] as DialogueTree]),
        ],
    );
};

const goesOn = ({ player }: { player: Player }): void => {
    if (orderOf(player)) {
        void watchClock(player);
    }
};

export default {
    pluginId: 'rs:gnome_deliveries',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: [...CUSTOMERS.easy, ...CUSTOMERS.hard].map(({ npc }) => npc),
            options: 'talk-to',
            walkTo: true,
            // Before anything else they say, to the one with their food; everybody else is passed on
            priority: 20,
            mayPass: true,
            handler: handOver,
        },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BOX, options: 'check', handler: checkBox },
        { type: 'player_init', handler: goesOn },
    ],
} as ContentPlugin;
