import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeItems } from './fare';
import { shiloIsOverrun } from './shilo-village';
import { Route, type Voyage, setSail } from './ship';

/**
 * Captain Shanks and the Lady of the Waves, south of Cairn Isle: to Port Khazard or Port Sarim for a ticket, which Seravel
 * sells in Shilo Village, or he does for a little more. Words, moods, prices and voyages are Lost City 377's
 * captain_shanks.rs2; the OSRS wiki's Transcript:Captain Shanks (rev 15149919) agrees with it.
 */
const SHANKS = 'rs:captain_shanks';
const TICKET = 'rs:ship_ticket';
const RUM = 'rs:karamjan_rum';
/** What he asks for a ticket: more than Seravel's 25. */
const [CHEAPEST, DEAREST] = [26, 45];

const TO_KHAZARD: Voyage = {
    place: 'Port Khazard',
    route: Route.CAIRN_ISLE_TO_PORT_KHAZARD,
    destination: new Position(2680, 3150, 0),
    delay: 9,
    arrival: `You arrive safely in the quiet fishing port of Khazard.`,
};
const TO_PORT_SARIM: Voyage = {
    place: 'Port Sarim',
    route: Route.CAIRN_ISLE_TO_PORT_SARIM,
    destination: new Position(3047, 3235, 0),
    delay: 15,
    arrival: `The ship arrives in busy Port Sarim.`,
};

const hasTicket = (player: Player): boolean => player.inventory.has(gameId(TICKET));

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'shanks' }];
    if (shiloIsOverrun(player)) {
        await dialogue(participants, [
            shanks => [
                Mood.sad,
                `Oh dear, this ship is in a terrible state. And I just can't get the items I need to repair it because Shilo village is overrun with zombies.`,
            ],
        ]);
        return;
    }

    let voyage: Voyage | null = null;
    const sails = (option: string, to: Voyage): [string, DialogueTree] => [
        option,
        [
            player => [Mood.happy, option],
            shanks => [Mood.happy, `Very well then me old shipmate, I'll just take your ticket and then we'll set sail.`],
            execute(() => (voyage = to)),
        ],
    ];
    const whereTo = (question: string) => options =>
        titled(`Captain Shanks asks, '${question}'`, [
            ...sails(`Khazard Port please.`, TO_KHAZARD),
            ...sails(`Port Sarim please.`, TO_PORT_SARIM),
            `Nowhere just at the moment thanks.`,
            [
                player => [Mood.happy, `Nowhere just at the moment thanks.`],
                shanks => [Mood.happy, `Very well then me old shipmate, Just let me know if you change your mind.`],
            ],
        ]);
    const greeting = shanks => [Mood.happy, `Hello there shipmate! I sail to Khazard Port and to Port Sarim. Where are you bound?`];

    if (hasTicket(player)) {
        await dialogue(participants, [greeting, whereTo(`Where are you bound?`)]);
    } else {
        const price = randomBetween(CHEAPEST, DEAREST);
        let buys = false;
        await dialogue(participants, [
            greeting,
            shanks => [
                Mood.happy,
                `I see you don't have a ticket for the ship, my colleague normally only sells them in Shilo village. But I could sell you one for a small additional charge. Shall we say ${price} gold pieces`,
            ],
            options =>
                titled(`Buy a ticket for ${price} gold pieces.`, [
                    `Yes, I'll buy a ticket for the ship.`,
                    [player => [Mood.happy, `Yes, I'll buy a ticket for the ship.`], execute(() => (buys = true))],
                    `No thanks, not just at the moment.`,
                    [
                        player => [Mood.happy, `No thanks, not just at the moment.`],
                        shanks => [Mood.happy, `Very well me old shipmate, come back if you change your mind now.`],
                    ],
                ]),
        ]);
        if (!buys) {
            return;
        }
        if (coinsHeld(player) < price) {
            await dialogue(participants, [
                shanks => [
                    Mood.sad,
                    `Sorry me old shipmate, but you seem to be financially challenged at the moment. Come back when your coffers are full!`,
                ],
            ]);
            return;
        }
        payCoins(player, price);
        giveOrDrop(player, { itemId: gameId(TICKET), amount: 1 });
        await dialogue(participants, [
            shanks => [Mood.happy, `It's a good deal and no mistake. Here you go me old shipmate, here's your ticket.`],
            shanks => [Mood.happy, `Ok, now you have your ticket, do you want to sail anywhere?`],
            whereTo(`Do you want to sail anywhere?`),
        ]);
    }

    if (voyage && takeItems(player, gameId(TICKET), 1) === 1) {
        const lostRum = takeItems(player, gameId(RUM), player.inventory.amount(gameId(RUM))) > 0;
        await setSail(player, voyage, null, lostRum ? LOST_RUM : []);
    }
};

const LOST_RUM = [`During the trip you lose your rum to a sailor in a game of dice.`, `Better luck next time!`];

export default {
    pluginId: 'rs:cairn_ship',
    hooks: [{ type: 'npc_interaction', npcs: SHANKS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
