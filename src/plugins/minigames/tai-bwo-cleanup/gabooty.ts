import { findShop } from '@engine/config/config-handler';
import { type Talk, asks, choose, say, says } from './talk';

/**
 * Gabooty of his two shops, the trading sticks they take and the gnomes' cocktails they sell: Old School's Transcript:Gabooty, which RuneScape's
 * bears out line for line. The menu after the last question is Old School's; RuneScape's page sends one back to the one before it.
 *
 * UNVERIFIED (RT-2): that it is of 2006, as both transcripts prove August 2007 or before. A film of somebody asking him would settle it.
 */
const COOPERATIVE = 'rs:shop/tai_bwo_wannai_cooperative';
const DRINKS = 'rs:shop/tai_bwo_wannai_drinksies';

const TRADING_STICKS = 'What are trading sticks?';
const LIKES = 'What sort of things do the local villagers like?';
const SHOP = 'You run a shop?';
const LOOK = 'Can I take a look at what you have to sell?';
const ONE_SORT = 'Why do you only take one sort of Gnome cocktail?';
const ANOTHER = 'I want to ask another question.';
const THANKS = 'Ok, thanks.';
type Question = typeof TRADING_STICKS | typeof LIKES | typeof SHOP | typeof LOOK | typeof ONE_SORT | typeof ANOTHER | typeof THANKS;

const looksAtShops = async (talk: Talk): Promise<void> => {
    const COOP = 'The Cooperative';
    const DRINKS_STORE = 'The Drinks Store';
    const NONE = 'None thanks...';
    await say(talk, asks(LOOK), says('Sure you can...which shop would you like to see? The Cooperative or Drinks store?'));
    const chosen = await choose(talk, COOP, DRINKS_STORE, NONE);
    if (chosen === NONE) {
        await say(talk, asks(NONE));
    } else if (chosen) {
        findShop(chosen === COOP ? COOPERATIVE : DRINKS)?.open(talk.player);
    }
};

/** What he answers, and what may be asked after it. */
const ANSWERS = {
    [TRADING_STICKS]: {
        lines: [
            "They're the local currency Bwana, it's used in Tai Bwo Wannai, there's usually some odd jobs that need doing around the village which you could do to earn some trading sticks.",
            "Or, if you have something which the local villagers might like, you could sell it to me and I'll pay you for it in trading sticks.",
        ].map(says),
        mayAsk: [LIKES, SHOP, ANOTHER, THANKS],
    },
    [SHOP]: {
        lines: [
            "Yes, it's the Tai Bwo cooperative... catchy name huh! We sell a few local village trinkets and tools. Also, there are a few items that we're actually looking to stock for the locals' sake.",
            "If you happen across any of them please bring them to me, I'll pay a good price for them. I'm sure you'll find the prices very reasonable.",
        ].map(says),
        mayAsk: [TRADING_STICKS, SHOP, LOOK, ONE_SORT, ANOTHER],
    },
    [ONE_SORT]: {
        lines: [
            says(
                "It's funny that actually. I've managed to get a good deal with the pilot of that gnome glider. He can supply me directly now. However, it's really interesting that the local villagers really like the gnome cocktails made by the",
            ),
            says('adventurers passing through this way.'),
            asks("Why, what's the difference?"),
            says(
                "I think it may just be that they're made fresher, or there is a slight twist in the flavour of the drink, you know, a little more of this, a little less of that, it all adds up and makes for an interesting tipple!",
            ),
        ],
        mayAsk: [TRADING_STICKS, SHOP, LOOK, THANKS],
    },
} satisfies Partial<Record<Question, { lines: ReturnType<typeof says>[]; mayAsk: Question[] }>>;

/** Asked what he does; whether he is ready for another question when he has told it. */
export const gabooty = async (talk: Talk): Promise<boolean> => {
    await say(
        talk,
        says(
            "Not much really... I run a local shop which earns me a few trading sticks, but that's about it. I keep myself to myself really.",
        ),
    );
    let mayAsk: Question[] = [TRADING_STICKS, SHOP, ANOTHER, THANKS];
    for (;;) {
        const question = await choose(talk, ...mayAsk);
        switch (question) {
            case undefined:
                return false;
            case LIKES:
                return say(
                    talk,
                    asks(LIKES),
                    says(
                        "Gnome cocktails! It's amazing but we all just love them! Luckily I've managed to get stocks of the gnome made cocktails and I supply those to my favourite customers. However, many of the customers really like the cocktails",
                    ),
                    says(
                        "made by the adventurers passing through this way. If you ever happen to have any, bring them my way! I'll give you a good deal on it that's for sure!",
                    ),
                    asks('How did the villagers ever get to try any gnome cocktails?'),
                    says(
                        "I think it was that gnome pilot who crashed his glider, perhaps he had a little mini-bar on board? Come to think about it, you'd expect the little guy to get his stuff together and move on out of here wouldn't you? He",
                    ),
                    says('must love the jungle to have stayed here so long!'),
                );
            case LOOK:
                await looksAtShops(talk);
                return false;
            case ANOTHER:
                return say(talk, asks(ANOTHER), says('Sure, what do you want to ask?'));
            case THANKS:
                await say(talk, asks(THANKS));
                return false;
            default:
                if (!(await say(talk, asks(question), ...ANSWERS[question].lines))) {
                    return false;
                }
                mayAsk = ANSWERS[question].mayAsk;
        }
    }
};
