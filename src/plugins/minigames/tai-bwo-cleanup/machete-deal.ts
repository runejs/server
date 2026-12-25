import { gameId } from '@engine/config/item-keys';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type Talk, asks, box, choose, say, says } from './talk';

/**
 * Safta Doc's deal: three gems, a gout tuber and trading sticks for a gem-bladed machete. The talk is the OSRS wiki's Transcript:Safta
 * Doc, and the opal's sale is recorded whole (OSRS, capture 1858 from tick 20587).
 *
 * UNVERIFIED (CW-102): what is said to one who has the sticks but lacks the gems or the tuber, for which there is only the line about the
 * sticks. A film or a recording would settle it.
 */
interface Deal {
    machete: string;
    /** As it is named in the menu, in the talk, and as it is sold. */
    menu: string;
    named: string;
    gems: string[];
    wanted: string;
    asked: string;
    sticks: number;
}
const DEALS: Deal[] = [
    {
        machete: 'rs:opal_machete',
        menu: 'Opal machete.',
        named: 'opal machete',
        gems: ['rs:uncut_opal', 'rs:opal'],
        wanted: '3 opals',
        asked: '3 opals',
        sticks: 300,
    },
    {
        machete: 'rs:jade_machete',
        menu: 'Jade machete.',
        named: 'Jade machete',
        gems: ['rs:uncut_jade', 'rs:jade'],
        wanted: '3 Jades',
        asked: '3 jades',
        sticks: 600,
    },
    {
        machete: 'rs:red_topaz_machete',
        menu: 'Red Topaz machete.',
        named: 'Red Topaz machete',
        gems: ['rs:uncut_red_topaz', 'rs:red_topaz'],
        wanted: '3 Red Topaz',
        asked: '3 Red Topaz',
        sticks: 1200,
    },
];
const GEMS = 3;
const TUBER = 'rs:gout_tuber';
const STICKS = 'rs:trading_sticks';
const TALK = 'Talk to Safta-doc';
const BACK = 'Go back to machete descriptions';

const slotsOf = ({ player }: Talk, keys: string[]): number[] => keys.flatMap(key => player.inventory.findAll(gameId(key)));

const sell = async (talk: Talk, { machete, named, gems, asked, sticks }: Deal): Promise<void> => {
    const { player } = talk;
    await say(
        talk,
        says(
            `Ok Bwana, if you want to order the ${named}, I need ${asked}, either cut or uncut, 1 gout plant tuber and ${sticks} trading sticks please.`,
        ),
    );
    const purse = player.inventory.findIndex(gameId(STICKS));
    const held = purse === -1 ? 0 : player.inventory.amountInStack(purse);
    const lacks = held < sticks ? 'trading sticks' : slotsOf(talk, [TUBER]).length === 0 ? 'gout tubers' : 'gems';
    if (held < sticks || slotsOf(talk, [TUBER]).length === 0 || slotsOf(talk, gems).length < GEMS) {
        await say(talk, asks(`I don't have enough ${lacks}, sorry.`), says('Ok Bwana, come back when you have them.'));
        return;
    }
    for (const slot of [...slotsOf(talk, gems).slice(0, GEMS), slotsOf(talk, [TUBER])[0]]) {
        player.removeItem(slot);
    }
    if (held === sticks) {
        player.removeItem(purse);
    } else {
        player.inventory.set(purse, { itemId: gameId(STICKS), amount: held - sticks });
    }
    giveOrDrop(player, { itemId: gameId(machete), amount: 1 });
    await say(talk, says(`There you go Bwana, a nice new ${named} for you.`));
    await box(talk, machete, `Safta doc sells you ${named === 'opal machete' ? 'an' : 'a'} ${named}.`);
};

const WHY_GEMS = 'Why do you need gems?';
const WHY_TUBER = 'Why do you need a gout plant tuber?';
const WHY_DEAR = 'Why is it so expensive?';
const AGAIN = 'Let me see the machetes again.';
const THANKS = 'Ok, thanks.';
/** True when the player wants to see the machetes again. */
const explain = async (talk: Talk): Promise<boolean> => {
    await say(talk, says('So Bwana, do you like the look of the machetes?'));
    for (;;) {
        const chosen = await choose(talk, WHY_GEMS, WHY_TUBER, WHY_DEAR, AGAIN, THANKS);
        switch (chosen) {
            case WHY_GEMS:
                await say(
                    talk,
                    asks(WHY_GEMS),
                    says(
                        "They're tougher than just metal on its own, plus it's the only such resource naturally available in this region.",
                    ),
                );
                break;
            case WHY_TUBER:
                await say(
                    talk,
                    asks(WHY_TUBER),
                    says(
                        "It's one of the harder to find resources which I mix with other ingredients in order to bind the ground down gem dust to the surface of the metal bladed machete.",
                    ),
                    says(
                        "You can sometimes, if you're lucky, find the plant if you hack away at the jungle around here. You'll need to find a way to dig up the tubers though, they're the important part of the plant.",
                    ),
                );
                break;
            case WHY_DEAR:
                await say(
                    talk,
                    asks(WHY_DEAR),
                    says(
                        "Expensive bwana, it's quite reasonably priced if you ask me. I can make it cheaper than Gabooty charges for it, that's for sure. And after all, I have to earn a living around here as well you know, I have children to feed!",
                    ),
                );
                break;
            case AGAIN:
                return true;
            case THANKS:
                await say(talk, asks(THANKS));
                return false;
            default:
                return false;
        }
    }
};

/** What Safta Doc does. True when the player would ask about something else. */
export const offerMachetes = async (talk: Talk): Promise<boolean> => {
    const YES = "Yes, I'd like to get a machete.";
    const ANOTHER = "No thanks, but I'd like to ask another question.";
    const LEAVE = 'No thanks, I have to go.';
    await say(
        talk,
        says("I's been making da machetes for Gabooty's shop Bwana!"),
        says('If you want me to make you a machete we can do a deal if you like.'),
    );
    const answer = await choose(talk, YES, ANOTHER, LEAVE);
    if (answer !== YES) {
        if (answer === LEAVE) {
            await say(talk, asks(LEAVE));
        }
        return answer === ANOTHER;
    }
    await say(
        talk,
        asks(YES),
        says(
            "Ok Bwana, here's the deal. There are three gem bladed machete types, in order of quality and hacking proficiency, they're ordered from low to high as follows.",
        ),
    );
    for (;;) {
        const chosen = await choose(talk, ...DEALS.map(({ menu }) => menu), TALK);
        if (chosen === undefined || (chosen === TALK && !(await explain(talk)))) {
            return false;
        }
        const deal = DEALS.find(({ menu }) => menu === chosen);
        if (!deal) {
            continue;
        }
        const kind = deal.named.replace(' machete', '');
        await box(
            talk,
            deal.machete,
            `${kind === 'opal' ? 'Opal' : kind} bladed machete - Safta doc needs the following to make this machete : ${deal.wanted} - cut or uncut, 1 gout tuber plant and ${deal.sticks} trading sticks.`,
        );
        const order = await choose(talk, `Order the ${kind === 'opal' ? 'Opal' : kind} machete.`, BACK);
        if (order !== BACK) {
            if (order) {
                await sell(talk, deal);
            }
            return false;
        }
    }
};
