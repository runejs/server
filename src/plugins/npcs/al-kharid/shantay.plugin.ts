import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Shantay, at the Shantay Pass: his shop, his 5-coin pass, and his jail for a player who calls themself an outlaw, with
 * a fine or a transfer to Port Sarim's prison. Lost City 377's shantay.rs2, and where it differs the OSRS wiki's
 * Transcript:Shantay (his words before Port Sarim, a full inventory). Every face is the script's own, neutral. His
 * gate, guard, cell door and chest are shantay-pass.plugin.ts.
 */

const SHOP = 'rs:shantays_shop';
const PASS = 'rs:shantay_pass';
const COINS = 'rs:coins';
const PRICE = 5;
/**
 * Where the guards put an outlaw (2004scape's 0_51_48_32_52), and the cell in Port Sarim's maximum security prison: as recorded (OSRS 323
 * t3273), and by our cache a shut room, whose lock is picked to get out of it (the RuneScape wiki's Shantay, 13 November 2007). Lost City has the
 * corridor before it, 0_47_49_9_46, from where one simply walks away.
 */
const JAIL = new Position(3296, 3124, 0);
const PORT_SARIM_PRISON = new Position(3014, 3180, 0);
/** What Shantay knows of a player: kept in their save, as 2004scape's %shantay_jail_progress. */
const KEY = 'shantay';
type Progress = 'talked' | 'jailed' | 'paid';

export const progress = (player: Player): Progress | undefined => player.savedMetadata[KEY] as Progress | undefined;

const coins = (player: Player): number => player.inventory.amount(gameId(COINS));

/** Takes some of an inventory stack (coins, passes), leaving the rest where it was; false when they hold none. */
export const takeFromStack = (player: Player, key: string, amount: number): boolean => {
    const slot = player.inventory.findIndex(gameId(key));
    const stack = player.inventory.items[slot];
    if (!stack) {
        return false;
    }
    player.inventory.remove(slot, false);
    if (stack.amount > amount) {
        player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - amount }, false);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    return true;
};

const openShop = (player: Player): void => {
    findShop(SHOP)?.open(player);
};

/** "I want to buy a shantay pass for 5 gold coins." */
const buyPass = async (player: Player, npc: Npc, said = true): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    if (coins(player) < PRICE) {
        const tree: DialogueTree = [
            ...(said ? [(player: Player) => [Mood.neutral, 'I want to buy a shantay pass for 5 gold coins.']] : []),
            (shantay: Npc) => [Mood.neutral, "Sorry friend, the Shantay Pass is 5 gold coins. You don't seem to have enough money!"],
        ];
        await dialogue([player, shantay], tree);
        return;
    }
    if (!player.inventory.hasSpace() && !player.inventory.has(gameId(PASS))) {
        const tree: DialogueTree = [
            ...(said ? [(player: Player) => [Mood.neutral, 'I want to buy a shantay pass for 5 gold coins.']] : []),
            (shantay: Npc) => [Mood.neutral, "Sorry friend, you'll need more inventory space to buy a pass."],
        ];
        await dialogue([player, shantay], tree);
        return;
    }
    // Walked off, the talk just ends: here and below, nothing is sold, fined or sent anywhere (a script's own end)
    if (said && !(await dialogue([player, shantay], [player => [Mood.neutral, 'I want to buy a shantay pass for 5 gold coins.']]))) {
        return;
    }
    takeFromStack(player, COINS, PRICE);
    player.giveItem(gameId(PASS));
    await dialogue([player], [item => [gameId(PASS), 'You purchase a Shantay Pass.']]);
};

/**
 * Off to Port Sarim's prison, with his parting words, said on every way there but one: one box, as filmed on 22 December 2007
 * (video musebDgKTpU) and in Lost City 377.
 */
const transport = async (player: Player, npc: Npc): Promise<void> => {
    const heard = await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            shantay => [
                Mood.neutral,
                "You are to be transported to a maximum security prison in Port Sarim. I hope you've learnt an important lesson from this.",
            ],
        ],
    );
    if (!heard) {
        return;
    }
    sendToPortSarim(player);
};

const sendToPortSarim = (player: Player): void => {
    player.sendMessage('You find yourself in a prison.');
    player.teleport(PORT_SARIM_PRISON);
    player.face(new Position(PORT_SARIM_PRISON.x - 1, PORT_SARIM_PRISON.y, 0));
};

/** "I'll pay the fine.": with too little on them, from the bank. */
const payFromBank = async (player: Player, npc: Npc): Promise<void> => {
    const heard = await dialogue(
        [player, { npc, key: 'shantay' }],
        [player => [Mood.neutral, "I'll pay the fine."], shantay => [Mood.neutral, "Okay then..., you'll need access to your bank."]],
    );
    if (!heard) {
        return;
    }
    openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
};

/** "No thanks, you're not having my money.", asked whether to pay from the bank: straight to Port Sarim. */
// UNVERIFIED (MF-4): "Very well, I grow tired of you…" is OSRS's, from the wiki's transcript; Lost City 377 repeats "You have a
// choice…" here. A 2005-07 video of a player with the fine only in the bank would settle it.
const refuseBank = async (player: Player, npc: Npc): Promise<void> => {
    const heard = await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            player => [Mood.neutral, "No thanks, you're not having my money."],
            shantay => [Mood.neutral, "Very well, I grow tired of you, you'll be taken to a new jail in Port Sarim."],
        ],
    );
    if (!heard) {
        return;
    }
    sendToPortSarim(player);
};

/** "No thanks, you're not having my money.": pay after all, or Port Sarim. */
const refuseFine = async (player: Player, npc: Npc): Promise<void> => {
    let choice = 0;
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            player => [Mood.neutral, "No thanks, you're not having my money."],
            shantay => [
                Mood.neutral,
                'You have a choice. You can either pay five gold pieces or... You can be transported to a maximum security prison in Port Sarim.',
            ],
            shantay => [Mood.neutral, 'Will you pay the five gold pieces?'],
            options => ['Yes, okay.', [execute(() => (choice = 1))], 'No, do your worst!', [execute(() => (choice = 2))]],
        ],
    );
    if (choice === 1) {
        await payFine(player, npc);
    } else if (choice === 2) {
        await transport(player, npc);
    }
};

/** "Yes, okay.": the fine from the inventory, else the bank or Port Sarim. */
const payFine = async (player: Player, npc: Npc): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    const heard = await dialogue(
        [player, shantay],
        [player => [Mood.neutral, 'Yes, okay.'], shantay => [Mood.neutral, 'Good, I see that you have come to your senses.']],
    );
    if (!heard) {
        return;
    }
    if (coins(player) < PRICE) {
        if (!(await dialogue([player, shantay], [shantay => [Mood.neutral, "You don't have that kind of cash on you I see."]]))) {
            return;
        }
        if (player.bank.amount(gameId(COINS)) >= PRICE) {
            let choice = 0;
            await dialogue(
                [player, shantay],
                [
                    shantay => [
                        Mood.neutral,
                        'But perhaps you have some in your bank? Or would you prefer the maximum security prison in Port Sarim.',
                    ],
                    shantay => [Mood.neutral, 'Which is it going to be?'],
                    options => [
                        "I'll pay the fine.",
                        [execute(() => (choice = 1))],
                        "No thanks, you're not having my money.",
                        [execute(() => (choice = 2))],
                    ],
                ],
            );
            if (choice === 1) {
                await payFromBank(player, npc);
            } else if (choice === 2) {
                await refuseBank(player, npc);
            }
            return;
        }
        await transport(player, npc);
        return;
    }
    takeFromStack(player, COINS, PRICE);
    player.savedMetadata[KEY] = 'paid';
    player.sendMessage('You hand over five gold pieces to Shantay.');
    await dialogue([player, shantay], [shantay => [Mood.neutral, 'Great Effendi, now please try to keep the peace.']]);
    player.sendMessage('Shantay unlocks the door to the cell.');
};

/** "I am definitely an outlaw, prepare to die!" */
const arrest = async (player: Player, npc: Npc): Promise<void> => {
    const heard = await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            player => [Mood.neutral, 'I am definitely an outlaw, prepare to die!'],
            shantay => [Mood.neutral, 'Ha, very funny.....'],
            shantay => [Mood.neutral, `Guards arrest ${player.appearance.gender === 0 ? 'him' : 'her'}!`],
        ],
    );
    if (!heard) {
        return;
    }
    player.sendMessage('The guards arrest you and place you in the jail.');
    await player.delayManager.scriptDelay(2);
    player.savedMetadata[KEY] = 'jailed';
    player.teleport(JAIL);
    await askForFine(player, npc, "You'll have to stay in there until you pay the fine of five gold pieces. Do you want to pay now?");
};

/** Shantay asks a jailed player for the fine: on the arrest, and again whenever they try the cell's door. */
export const askForFine = async (player: Player, npc: Npc, question: string): Promise<void> => {
    let choice = 0;
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            shantay => [Mood.neutral, question],
            options => [
                'Yes, okay.',
                [execute(() => (choice = 1))],
                "No thanks, you're not having my money.",
                [execute(() => (choice = 2))],
            ],
        ],
    );
    if (choice === 1) {
        await payFine(player, npc);
    } else if (choice === 2) {
        await refuseFine(player, npc);
    }
};

/** A player who got out of jail without paying, met again: he lets it go. */
export const scoldEscapee = async (player: Player, npc: Npc): Promise<void> => {
    player.savedMetadata[KEY] = 'talked';
    await dialogue(
        [player, { npc, key: 'shantay' }],
        [
            shantay => [
                Mood.neutral,
                "You should be in jail! Well, no doubt the authorities in Port Sarim know what they're doing. But if you get into any more trouble, you'll be stuck back in jail.",
            ],
        ],
    );
};

/** "What is this place?" */
const whatIsThisPlace = async (player: Player, npc: Npc): Promise<void> => {
    const shantay = { npc, key: 'shantay' };
    if (progress(player) === 'jailed') {
        await scoldEscapee(player, npc);
        return;
    }
    let choice = 0;
    await dialogue(
        [player, shantay],
        [
            player => [Mood.neutral, 'What is this place?'],
            shantay => [
                Mood.neutral,
                'This is the pass of Shantay. I guard this area with my men. I am responsible for keeping this pass open and repaired.',
            ],
            shantay => [
                Mood.neutral,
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
                player => [Mood.neutral, 'I am a little inexperienced.'],
                shantay => [
                    Mood.neutral,
                    'Can I recommend that you purchase a full waterskin and a knife! These items will no doubt save your life. A waterskin will keep water from evaporating in the desert.',
                ],
                shantay => [
                    Mood.neutral,
                    "And a keen woodsman with a knife can extract the juice from a cactus. Before you go into the desert, it's advisable to wear desert clothes. It's very hot in the desert and you'll surely cook if you wear armour.",
                ],
                shantay => [
                    Mood.neutral,
                    'To keep the pass bandit free, we charge a small toll of five gold pieces. You can buy a desert pass from me, just ask me to open the shop. You can also use our free banking services by clicking on the chest.',
                ],
            ],
        );
    } else if (choice === 3) {
        await dialogue(
            [player, shantay],
            [
                player => [Mood.neutral, "Er, neither, I'm an adventurer."],
                shantay => [
                    Mood.neutral,
                    "Great, I have just the thing for the desert adventurer. I sell desert clothes which will keep you cool in the heat of the desert. I also sell waterskins so that you won't die in the desert.",
                ],
                shantay => [
                    Mood.neutral,
                    "A waterskin and a knife help you survive from the juice of a cactus. Use the chest to store your items, we'll take them to the bank. It's hot in the desert, you'll bake in all that armour.",
                ],
                shantay => [
                    Mood.neutral,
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
                [player => [Mood.neutral, 'I must be going.'], shantay => [Mood.neutral, 'So long...']],
                'Why do I have to pay to go into the desert?',
                [execute(() => (next = 'why'))],
            ],
        ],
    );
    if (next === 'shop') {
        await seeShop(player, npc);
    } else if (next === 'why') {
        await dialogue([player, shantay], [player => [Mood.neutral, 'Why do I have to pay to go into the desert?']]);
        player.sendMessage('Shantay opens his arms wide as if to embrace you.');
        await player.delayManager.scriptDelay(3);
        let shop = false;
        await dialogue(
            [player, shantay],
            [
                shantay => [
                    Mood.neutral,
                    'Effendi, you insult me! I am not interested in making a profit from you! I merely seek to cover my expenses in keeping this pass open.',
                ],
                shantay => [
                    Mood.neutral,
                    "There is repair work to carry out and also the men's wages to consider. For the paltry sum of 5 Gold pieces, I think we offer a great service.",
                ],
                options => [
                    'Can I see what you have to sell please?',
                    [execute(() => (shop = true))],
                    'I must be going.',
                    [player => [Mood.neutral, 'I must be going.'], shantay => [Mood.neutral, 'So long...']],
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
        [player => [Mood.neutral, 'Can I see what you have to sell please?'], shantay => [Mood.neutral, 'Absolutely Effendi!']],
    );
    openShop(player);
};

/** The odds of the paper, once a talk has been open this long (the OSRS wiki's 1/128; the ten ticks are RuneScape's). */
const PAPER_ODDS = 128;
const PAPER_TICKS = 10;

/** A scrumpled paper falls from his pocket, now and then, while a talk with him stays open. */
const dropPaperWhile = async (player: Player, npc: Npc, talking: () => boolean): Promise<void> => {
    await schedule(PAPER_TICKS);
    if (!talking() || randomBetween(1, PAPER_ODDS) !== 1) {
        return;
    }
    player.sendMessage("Something drops out of Shantay's pocket onto the floor.");
    player.sendMessage('It looks like a piece of paper.');
    player.instance.spawnWorldItem({ itemId: gameId('rs:scrumpled_paper'), amount: 1 }, npc.position, { owner: player, expires: 300 });
};

const converse = async (player: Player, npc: Npc): Promise<void> => {
    const first = progress(player) === undefined;
    if (first) {
        player.savedMetadata[KEY] = 'talked';
    }
    let next = '';
    const greeting: DialogueTree = [
        (shantay: Npc) => [
            Mood.neutral,
            first
                ? 'Hello effendi, I am Shantay.'
                : "Hello again friend. Please read the billboard poster before going into the desert. It'll give yer details on the dangers you can face.",
        ],
        ...(first
            ? [
                  (shantay: Npc) => [
                      Mood.neutral,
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
            [(player: Player) => [Mood.neutral, 'I must be going.'], (shantay: Npc) => [Mood.neutral, 'So long...']],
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

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let talking = true;
    void dropPaperWhile(player, npc, () => talking);
    try {
        await converse(player, npc);
    } finally {
        talking = false;
    }
};

export default {
    pluginId: 'rs:shantay',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:shantay', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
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
