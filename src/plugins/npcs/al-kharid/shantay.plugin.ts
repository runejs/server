import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';

/**
 * Shantay, at the Shantay Pass (2004scape's shantay.rs2): his shop, his 5-coin pass, and his jail for a player who
 * calls themself an outlaw, with a fine or a transfer to Port Sarim's prison.
 */

const SHOP = 'rs:shantays_shop';
const PASS = 'rs:shantay_pass';
const COINS = 'rs:coins';
const PRICE = 5;
/** Where the guards put an outlaw, and Port Sarim's maximum security prison (2004scape's 0_51_48_32_52, 0_47_49_9_46). */
const JAIL = new Position(3296, 3124, 0);
const PORT_SARIM_PRISON = new Position(3017, 3182, 0);
/** What Shantay knows of a player: kept in their save, as 2004scape's %shantay_jail_progress. */
const KEY = 'shantay';
type Progress = 'talked' | 'jailed' | 'paid';

const progress = (player: Player): Progress | undefined => player.savedMetadata[KEY] as Progress | undefined;

const coins = (player: Player): number => player.inventory.amount(gameId(COINS));

/** Takes coins from the inventory's stack. */
const takeCoins = (player: Player, amount: number): void => {
    const slot = player.inventory.findIndex(gameId(COINS));
    const stack = player.inventory.items[slot];
    if (!stack) {
        return;
    }
    player.inventory.remove(slot, false);
    if (stack.amount > amount) {
        player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - amount }, false);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

const openShop = (player: Player): void => {
    findShop(SHOP)?.open(player);
};

const wait = async (player: Player, ticks: number): Promise<void> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
    } catch {
        // Interrupted: carry on
    }
};

/** "I want to buy a shantay pass for 5 gold coins." */
const buyPass = async (player: Player, npc: Npc, said = true): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    if (coins(player) < PRICE) {
        const tree: DialogueTree = [
            ...(said ? [(player: Player) => [Emote.GENERIC, 'I want to buy a shantay pass for 5 gold coins.']] : []),
            (shantay: Npc) => [Emote.GENERIC, "Sorry friend, the Shantay Pass is 5 gold coins. You don't seem to have enough money!"],
        ];
        await dialogue([player, shantay], tree);
        return;
    }
    if (said) {
        await dialogue([player, shantay], [player => [Emote.GENERIC, 'I want to buy a shantay pass for 5 gold coins.']]);
    }
    takeCoins(player, PRICE);
    player.giveItem(gameId(PASS));
    await dialogue([player], [item => [gameId(PASS), 'You purchase a Shantay Pass.']]);
};

const sendToPortSarim = (player: Player): void => {
    player.sendMessage('You find yourself in a prison.');
    player.teleport(PORT_SARIM_PRISON);
    player.face(new Position(PORT_SARIM_PRISON.x - 1, PORT_SARIM_PRISON.y, 0));
};

/** "I'll pay the fine.": with too little on them, from the bank. */
const payFromBank = async (player: Player, npc: Npc): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [player => [Emote.GENERIC, "I'll pay the fine."], shantay => [Emote.GENERIC, "Okay then..., you'll need access to your bank."]],
    );
    openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
};

/** "No thanks, you're not having my money.": pay after all, or Port Sarim. */
const refuseFine = async (player: Player, npc: Npc): Promise<void> => {
    let pays = false;
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            player => [Emote.GENERIC, "No thanks, you're not having my money."],
            shantay => [
                Emote.GENERIC,
                'You have a choice. You can either pay five gold pieces or... You can be transported to a maximum security prison in Port Sarim.',
            ],
            shantay => [Emote.GENERIC, 'Will you pay the five gold pieces?'],
            options => [
                'Yes, okay.',
                [execute(() => (pays = true))],
                'No, do your worst!',
                [player => [Emote.ANGRY, 'No, do your worst!']],
            ],
        ],
    );
    if (pays) {
        await payFromBank(player, npc);
        return;
    }
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            shantay => [
                Emote.GENERIC,
                "You are to be transported to a maximum security prison in Port Sarim. I hope you've learnt an important lesson from this.",
            ],
        ],
    );
    sendToPortSarim(player);
};

/** "Yes, okay.": the fine from the inventory, else the bank or Port Sarim. */
const payFine = async (player: Player, npc: Npc): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    await dialogue(
        [player, shantay],
        [player => [Emote.GENERIC, 'Yes, okay.'], shantay => [Emote.GENERIC, 'Good, I see that you have come to your senses.']],
    );
    if (coins(player) < PRICE) {
        await dialogue([player, shantay], [shantay => [Emote.GENERIC, "You don't have that kind of cash on you I see."]]);
        if (player.bank.amount(gameId(COINS)) >= PRICE) {
            let fromBank = false;
            await dialogue(
                [player, shantay],
                [
                    shantay => [
                        Emote.GENERIC,
                        'But perhaps you have some in your bank? Or would you prefer the maximum security prison in Port Sarim.',
                    ],
                    shantay => [Emote.GENERIC, 'Which is it going to be?'],
                    options => ["I'll pay the fine.", [execute(() => (fromBank = true))], "No thanks, you're not having my money.", []],
                ],
            );
            await (fromBank ? payFromBank(player, npc) : refuseFine(player, npc));
            return;
        }
        sendToPortSarim(player);
        return;
    }
    takeCoins(player, PRICE);
    player.savedMetadata[KEY] = 'paid';
    player.sendMessage('You hand over five gold pieces to Shantay.');
    await dialogue([player, shantay], [shantay => [Emote.HAPPY, 'Great Effendi, now please try to keep the peace.']]);
    player.sendMessage('Shantay unlocks the door to the cell.');
};

/** "I am definitely an outlaw, prepare to die!" */
const arrest = async (player: Player, npc: Npc): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            player => [Emote.ANGRY, 'I am definitely an outlaw, prepare to die!'],
            shantay => [Emote.LAUGH, 'Ha, very funny.....'],
            shantay => [Emote.ANGRY, `Guards arrest ${player.appearance.gender === 0 ? 'him' : 'her'}!`],
        ],
    );
    player.sendMessage('The guards arrest you and place you in the jail.');
    await wait(player, 2);
    player.savedMetadata[KEY] = 'jailed';
    player.teleport(JAIL);
    let pays = false;
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            shantay => [Emote.GENERIC, "You'll have to stay in there until you pay the fine of five gold pieces. Do you want to pay now?"],
            options => ['Yes, okay.', [execute(() => (pays = true))], "No thanks, you're not having my money.", []],
        ],
    );
    await (pays ? payFine(player, npc) : refuseFine(player, npc));
};

/** "What is this place?" */
const whatIsThisPlace = async (player: Player, npc: Npc): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    if (progress(player) === 'jailed') {
        player.savedMetadata[KEY] = 'talked';
        await dialogue(
            [player, shantay],
            [
                shantay => [
                    Emote.GENERIC,
                    "You should be in jail! Well, no doubt the authorities in Port Sarim know what they're doing. But if you get into any more trouble, you'll be stuck back in jail.",
                ],
            ],
        );
        return;
    }
    let choice = 0;
    await dialogue(
        [player, shantay],
        [
            player => [Emote.GENERIC, 'What is this place?'],
            shantay => [
                Emote.GENERIC,
                'This is the pass of Shantay. I guard this area with my men. I am responsible for keeping this pass open and repaired.',
            ],
            shantay => [
                Emote.GENERIC,
                'My men and I prevent outlaws from getting out of the desert. And we stop the inexperienced from a dry death in the sands. Which would you say you were?',
            ],
            options => [
                'I am definitely an outlaw, prepare to die!',
                [execute(() => (choice = 1))],
                'I am a little inexperienced.',
                [execute(() => (choice = 2))],
                "Er, neither, I'm an adventurer.",
                [execute(() => (choice = 3))],
            ],
        ],
    );
    if (choice === 1) {
        await arrest(player, npc);
        return;
    }
    if (choice === 2) {
        await dialogue(
            [player, shantay],
            [
                player => [Emote.GENERIC, 'I am a little inexperienced.'],
                shantay => [
                    Emote.GENERIC,
                    'Can I recommend that you purchase a full waterskin and a knife! These items will no doubt save your life. A waterskin will keep water from evaporating in the desert.',
                ],
                shantay => [
                    Emote.GENERIC,
                    "And a keen woodsman with a knife can extract the juice from a cactus. Before you go into the desert, it's advisable to wear desert clothes. It's very hot in the desert and you'll surely cook if you wear armour.",
                ],
                shantay => [
                    Emote.GENERIC,
                    'To keep the pass bandit free, we charge a small toll of five gold pieces. You can buy a desert pass from me, just ask me to open the shop. You can also use our free banking services by clicking on the chest.',
                ],
            ],
        );
    } else if (choice === 3) {
        await dialogue(
            [player, shantay],
            [
                player => [Emote.GENERIC, "Er, neither, I'm an adventurer."],
                shantay => [
                    Emote.GENERIC,
                    "Great, I have just the thing for the desert adventurer. I sell desert clothes which will keep you cool in the heat of the desert. I also sell waterskins so that you won't die in the desert.",
                ],
                shantay => [
                    Emote.GENERIC,
                    "A waterskin and a knife help you survive from the juice of a cactus. Use the chest to store your items, we'll take them to the bank. It's hot in the desert, you'll bake in all that armour.",
                ],
                shantay => [
                    Emote.GENERIC,
                    'To keep the pass open we ask for 5 gold pieces. And we give you a Shantay Pass, just ask to see what I sell to buy one.',
                ],
            ],
        );
    } else {
        return;
    }
    await afterwards(player, npc);
};

/** What follows "What is this place?": his shop, goodbye, or why the toll. */
const afterwards = async (player: Player, npc: Npc): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    let next = '';
    await dialogue(
        [player, shantay],
        [
            options => [
                'Can I see what you have to sell please?',
                [execute(() => (next = 'shop'))],
                'I must be going.',
                [player => [Emote.GENERIC, 'I must be going.'], shantay => [Emote.GENERIC, 'So long...']],
                'Why do I have to pay to go into the desert?',
                [execute(() => (next = 'why'))],
            ],
        ],
    );
    if (next === 'shop') {
        await seeShop(player, npc);
    } else if (next === 'why') {
        await dialogue([player, shantay], [player => [Emote.GENERIC, 'Why do I have to pay to go into the desert?']]);
        player.sendMessage('Shantay opens his arms wide as if to embrace you.');
        await wait(player, 3);
        let shop = false;
        await dialogue(
            [player, shantay],
            [
                shantay => [
                    Emote.ANGRY,
                    'Effendi, you insult me! I am not interested in making a profit from you! I merely seek to cover my expenses in keeping this pass open.',
                ],
                shantay => [
                    Emote.GENERIC,
                    "There is repair work to carry out and also the men's wages to consider. For the paltry sum of 5 Gold pieces, I think we offer a great service.",
                ],
                options => [
                    'Can I see what you have to sell please?',
                    [execute(() => (shop = true))],
                    'I must be going.',
                    [player => [Emote.GENERIC, 'I must be going.'], shantay => [Emote.GENERIC, 'So long...']],
                ],
            ],
        );
        if (shop) {
            await seeShop(player, npc);
        }
    }
};

/** "Can I see what you have to sell please?" */
const seeShop = async (player: Player, npc: Npc): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [player => [Emote.GENERIC, 'Can I see what you have to sell please?'], shantay => [Emote.HAPPY, 'Absolutely Effendi!']],
    );
    openShop(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    // Now and then a scrumpled paper falls from his pocket (2004scape's guess from OSRS: about one talk in a hundred)
    if (randomBetween(0, 99) === 0) {
        player.sendMessage("Something drops out of Shantay's pocket onto the floor.");
        player.sendMessage('It looks like a piece of paper.');
        player.instance.spawnWorldItem({ itemId: gameId('rs:scrumpled_paper'), amount: 1 }, npc.position, { owner: player, expires: 300 });
    }
    const first = progress(player) === undefined;
    if (first) {
        player.savedMetadata[KEY] = 'talked';
    }
    let next = '';
    const greeting: DialogueTree = [
        (shantay: Npc) => [
            Emote.GENERIC,
            first
                ? 'Hello effendi, I am Shantay.'
                : "Hello again friend. Please read the billboard poster before going into the desert. It'll give yer details on the dangers you can face.",
        ],
        ...(first
            ? [
                  (shantay: Npc) => [
                      Emote.GENERIC,
                      "I see you're new. Please read the billboard poster before going into the desert. It'll give yer details on the dangers you can face.",
                  ],
              ]
            : []),
        (options: unknown) => [
            'What is this place?',
            [execute(() => (next = 'what'))],
            'Can I see what you have to sell please?',
            [execute(() => (next = 'shop'))],
            'I must be going.',
            [(player: Player) => [Emote.GENERIC, 'I must be going.'], (shantay: Npc) => [Emote.GENERIC, 'So long...']],
            'I want to buy a shantay pass for 5 gold coins.',
            [execute(() => (next = 'pass'))],
        ],
    ];
    await dialogue([player, { npc, key: 'shantay' }], greeting);
    if (next === 'what') {
        await whatIsThisPlace(player, npc);
    } else if (next === 'shop') {
        await seeShop(player, npc);
    } else if (next === 'pass') {
        await buyPass(player, npc);
    }
};

export default {
    pluginId: 'rs:shantay',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:shantay', options: 'talk-to', walkTo: true, handler: talk },
        { type: 'npc_interaction', npcs: 'rs:shantay', options: 'trade', walkTo: true, handler: ({ player }) => openShop(player) },
        {
            type: 'npc_interaction',
            npcs: 'rs:shantay',
            options: 'buy-pass',
            walkTo: true,
            handler: ({ player, npc }) => buyPass(player, npc, false),
        },
    ],
};
