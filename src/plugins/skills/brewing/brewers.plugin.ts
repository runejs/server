import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';

/**
 * Blandebir of the Laughing Miner's brewery and Metarialus, the ghost of Port Phasmatys', who tell how it is done and fill a pot with ale
 * yeast: for 25 coins and for five ecto-tokens (the RuneScape wiki, 5 September 2007). Their words are the OSRS wiki's (revs 14289266 and
 * 15079255), who has Metarialus say Blandebir's.
 *
 * UNVERIFIED (MR-89): that they are the words of 2006; how Metarialus' yeast is agreed to and turned down, which no page has and is after
 * Blandebir's; and the moods past the first two lines (OSRS 378 t3506, Metarialus). A film of either would settle it.
 */
const YEAST = 'rs:ale_yeast';
const POT = 'rs:pot';

interface Brewer {
    currency: string;
    price: number;
    offer: string;
    /** How the price is spoken of by the player. */
    asPaid: string;
    lacking: string;
}
const BREWERS: Record<string, Brewer> = {
    'rs:blandebir': {
        currency: 'rs:coins',
        price: 25,
        offer: `Well, as a matter of fact I do, although I wouldn't describe it as spare. This ale yeast I've got is the best money can buy, but if you've got a pot I'll fill it for you for 25GP - very cheap as it happens.`,
        asPaid: '25GP',
        lacking: 'money',
    },
    'rs:metarialus': {
        currency: 'rs:ecto_token',
        price: 5,
        offer: `Well, as a matter of fact I do, although I wouldn't describe it as spare. This ale yeast I've got is the best you can get - if you've got a pot I'll fill it for you for 5 ectotokens. Coins are of no use to me.`,
        asPaid: '5 ectotokens',
        lacking: 'ectotokens',
    },
};
const GHOST = 'rs:metarialus';
const GHOSTSPEAK = 'rs:ghostspeak_amulet';

const HOW_TO_BREW: DialogueTree = [
    player => [Mood.quiz, `How do I brew ales?`],
    brewer => [
        Mood.happy,
        `Well first off you need to fill the vat with water - two bucketfuls should do the trick. Then you'll need to put in two handfuls of barley malt - that's roasted barley by the way.`,
    ],
    brewer => [
        Mood.happy,
        `After that you'll be putting your main ingredient in - this will decide which ale it is you're brewing. There should be some good guides around with recipes in.`,
    ],
    brewer => [
        Mood.happy,
        `Lastly you pour a pot full of ale yeast in, which'll start it off fermenting. Then all you have to do is wait for the good stuff.`,
    ],
];
const HOW_TO_BREW_CIDER: DialogueTree = [
    player => [Mood.quiz, `How do I brew cider?`],
    brewer => [
        Mood.happy,
        `First you'll need some apples. You'll need to crush them using this cider-press - four apples should make a full bucket of apple-mush. Take four buckets of mush and fill up the vat.`,
    ],
    brewer => [
        Mood.happy,
        `After that you pour a pot full of ale yeast in, which'll start it off fermenting. Then all you have to do is wait for the good stuff.`,
    ],
];
const WHEN_IT_IS_READY: DialogueTree = [
    player => [Mood.quiz, `What do I do once my ale has matured?`],
    brewer => [
        Mood.happy,
        `Well, once you've got a full vat of the good stuff, just turn the valve and your barrel will fill up with eight pints of whatever your chosen tipple is. Mind it's an empty barrel, though.`,
    ],
];

const canPay = (player: Player, { currency, price }: Brewer): boolean => player.inventory.amount(gameId(currency)) >= price;

const fillsPot = (player: Player, brewer: Brewer): void => {
    const pot = player.inventory.findIndex(gameId(POT));
    if (pot !== -1 && canPay(player, brewer)) {
        takeItems(player, gameId(brewer.currency), brewer.price);
        player.inventory.set(pot, { itemId: gameId(YEAST), amount: 1 });
    }
};

const sparesYeast = (player: Player, from: Brewer): DialogueTree => {
    const { offer, asPaid, lacking } = from;
    const lacks = [...(player.inventory.has(gameId(POT)) ? [] : ['an empty pot']), ...(canPay(player, from) ? [] : [`enough ${lacking}`])];
    return [
        player => [Mood.quiz, `Do you have any spare ale yeast?`],
        brewer => [Mood.happy, offer],
        lacks.length > 0
            ? player => [Mood.sad, `I don't have ${lacks.join(', or ')} I'm afraid.`]
            : options => [
                  `That's a good deal - please fill my pot with ale yeast for ${asPaid}.`,
                  [
                      player => [Mood.happy, `That's a good deal - please fill my pot with ale yeast for ${asPaid}.`],
                      execute(() => fillsPot(player, from)),
                  ],
                  `No, that's too much I'm afraid.`,
                  [player => [Mood.sad, `No, that's too much I'm afraid.`]],
              ],
    ];
};

/** One question and its answer. False when the player has asked enough, or has gone. */
const asksOn = async (action: Parameters<npcInteractionActionHandler>[0], begins: DialogueTree): Promise<boolean> => {
    const { player, npc } = action;
    let goesOn = false;
    const again = execute(() => {
        goesOn = true;
    });
    await dialogue(
        [player, { npc, key: 'brewer' }],
        [
            ...begins,
            options => [
                `How do I brew ales?`,
                [...HOW_TO_BREW, again],
                `How do I brew cider?`,
                [...HOW_TO_BREW_CIDER, again],
                `What do I do once my ale has matured?`,
                [...WHEN_IT_IS_READY, again],
                `Do you have any spare ale yeast?`,
                [...sparesYeast(player, BREWERS[npc.key]), again],
                `That's all I need to know, thanks.`,
                [player => [Mood.happy, `That's all I need to know, thanks.`]],
            ],
        ],
    );
    return goesOn;
};

const ASKS_FOR_HELP: DialogueTree = [player => [Mood.quiz, `Hello, I wonder if you could help me on this whole brewing thing...`]];

const talksTo: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    if (npc.key === GHOST && !player.isItemEquipped(GHOSTSPEAK)) {
        await dialogue([player, { npc, key: 'brewer' }], [...ASKS_FOR_HELP, brewer => [Mood.neutral, `Woooo wooo wooooo woooo.`]]);
        return;
    }
    let begins: DialogueTree = [...ASKS_FOR_HELP, brewer => [Mood.neutral, `I might be able to - what do you need to know?`]];
    while (await asksOn(action, begins)) {
        begins = [];
    }
};

export default {
    pluginId: 'rs:brewers',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: Object.keys(BREWERS),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talksTo,
        },
    ],
} satisfies ContentPlugin;
