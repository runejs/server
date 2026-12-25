import { cleanupOf } from './favour';
import { type Talk, asks, choose, say, says } from './talk';

/** What Murcaily has to tell about the work and who pays for it: the OSRS wiki's Transcript:Murcaily, whose first half is recorded (capture 1858). */
const ABOUT: [name: string, ...lines: string[]][] = [
    ['Sharimika.', 'Sharimika is married to Mamma Bufetta, Bwana. They live in the houses just in front of the tribal statue.'],
    [
        'Mamma Bufetta.',
        'Mamma Bufetta lives with her family in the building that faces the stone statue, she lives there with her husband Sharimika and her daughter Layleen.',
    ],
    ['Layleen.', 'Layleen is a young girl, the daughter of Mamma Bufetta and Sharimika, she lives with her parents.'],
    [
        'Karaday.',
        "Karaday is a young man and his chosen profession is fishing, he follows after his father Safta Doc in that respect. You can find him usually around the center of the village, that is when he's not off fishing.",
    ],
    [
        'Safta Doc.',
        "Safta Doc used to be a fisherman, but he's just about retired now. He has an interesting profession which you might like to talk to him about. You'll find him usually near the building with the anvil in it.",
        "It's just slightly north of the village statue.",
    ],
    [
        'Gabooty.',
        "Gabooty is a bit of a mystery, no one's sure where he came from! He's quite helpful though, you can find him in the middle of the village enclosure, to the south of Sharimika's house.",
    ],
    [
        'Fanellaman.',
        "Fanellaman was a fisherman, he's retired now, but he'll try and regale you with tales of his salty sea dog days. He's often walking up and down the western beach.",
    ],
    [
        'Jagbakoba.',
        "Jagbakoba is a wild hunter. He can be a bit aggressive but he'll reward anyone who helps to keep the village in good order. You'll find him to the south of the enclosure, near the fires.",
    ],
    [
        'Rionasta.',
        "Ah Rionasta! He's an enterprising man! Had a very good idea and is now much in demand, you'll find him between the blacksmith's and Timfraku's hut.",
    ],
    [
        'Murcaily.',
        "Murcaily! That's me! Well, what do you want to know?! I look after the teak and mahogany trees and make sure that we get payment of anyone who uses the facility. And I'm usually standing just about here!",
    ],
];
const MENU_1 = '-- Villager Menu 1 --';
const MENU_2 = '-- Villager Menu 2 --';
const MENU_3 = '-- Villager Menu 3 --';
const BACK = '* Back to original questions *';
const ANOTHER = '* Ask another question *';
const names = (from: number, to: number): string[] => ABOUT.slice(from, to).map(([name]) => name);
const MENUS: Record<string, string[]> = {
    [MENU_1]: [...names(0, 4), MENU_2],
    [MENU_2]: [...names(4, 8), MENU_3],
    [MENU_3]: [...names(8, 10), BACK, ANOTHER, MENU_1],
};

const whoPays = async (talk: Talk): Promise<typeof BACK | typeof ANOTHER | undefined> => {
    const asked = await say(
        talk,
        asks('Who do I get trading sticks from?'),
        says(
            "Well Bwana, there's a good ten villagers I know of who would show their appreciation for your effort. Who do you want to ask about?",
        ),
    );
    for (let menu = MENU_1; asked; ) {
        const chosen = await choose(talk, ...MENUS[menu]);
        if (chosen === undefined || chosen === BACK || chosen === ANOTHER) {
            return chosen;
        }
        if (MENUS[chosen]) {
            menu = chosen;
        } else if (
            !(await say(
                talk,
                ...ABOUT.find(([name]) => name === chosen)!
                    .slice(1)
                    .map(says),
            ))
        ) {
            return undefined;
        }
    }
    return undefined;
};

const FOR_THIS = 'Do I get anything for doing this?';
const WHO = 'Who do I get trading sticks from?';
const MACHETE = 'Where can I get a machete from?';
const JUNGLE = 'Where is this jungle?';
const FENCE = 'Where is the fence that needs to be repaired?';
const THANKS = 'Ok, thanks.';

/** The questions about the work. True when the player wants to ask about something else. */
export const askAboutWork = async (talk: Talk): Promise<boolean> => {
    let first: typeof FOR_THIS | typeof WHO = FOR_THIS;
    for (;;) {
        const chosen = await choose(talk, first, MACHETE, JUNGLE, FENCE, THANKS);
        switch (chosen) {
            case FOR_THIS:
                await say(
                    talk,
                    asks(FOR_THIS),
                    says(
                        'Yes Bwana, you gain experience in woodcutting. In addition many members of the community will reward you with trading sticks, our local currency, for your efforts.',
                    ),
                    asks('Trading sticks?'),
                    says(
                        "Correct Bwana, trading sticks! It's our form of local currency! Everything you do to help out in the village will give you some favour, but there's a maximum limit!",
                    ),
                    says(
                        "When you've reached one hundred percent, you cannot gain any more favour, you need to cash in your favour for trading sticks before you can increase your favour again.",
                    ),
                );
                first = WHO;
                break;
            case WHO: {
                const next = await whoPays(talk);
                if (next !== BACK) {
                    return next === ANOTHER;
                }
                first = FOR_THIS;
                break;
            }
            case MACHETE:
                await say(
                    talk,
                    asks(MACHETE),
                    says(
                        "You can purchase a standard machete from Jiminua's store. Gabooty has a selection of local items which you may like to purchase, including better machetes. Also, you may like to chat to Safta Doc, he may have a deal you'll find interesting.",
                    ),
                );
                break;
            case JUNGLE:
                await say(
                    talk,
                    asks(JUNGLE),
                    says(
                        "You'll find much of it to the southern end of Tai Bwo Wannai, outside of the village. Some is tougher than others so you may have difficulties cutting it back.",
                    ),
                    says(
                        'Beware though Bwana, those bushes can conceal a great many dangers or trophies, it could be the death... or the making of you!',
                    ),
                    asks('What do you mean by that?'),
                    says(
                        "It means that you may find something you wish you hadn't but then discover something you never thought you could! If you find me too vague, go and have a chat with Sharimika about it!",
                    ),
                );
                break;
            case FENCE:
                await say(
                    talk,
                    asks(FENCE),
                    says(
                        'This is to the South Bwana, you should see that there are sections which are rotten, but some other passers-by sometimes help out repairing it.',
                    ),
                    says("You'll need some thatching spars and a machete in order to repair the fence though Bwana."),
                );
                break;
            case THANKS:
                await say(talk, asks(THANKS));
                return false;
            default:
                return false;
        }
    }
};

/** Whether there is anything to do: from here on the player may hack at the jungle. */
export const tellOfWork = async (talk: Talk): Promise<boolean> => {
    const cleanup = cleanupOf(talk.player);
    if (cleanup.cut) {
        await say(
            talk,
            says("Apart from cutting back the jungle and repairing the fence, I think we've got most things covered now Bwana."),
        );
        const chosen = await choose(talk, 'Ask about cutting back the jungle.', THANKS);
        if (chosen === THANKS) {
            await say(talk, asks(THANKS));
        }
        return chosen !== undefined && chosen !== THANKS && askAboutWork(talk);
    }
    const heard = await say(
        talk,
        says(
            "Well Bwana, if you're stuck for something to do, you could always do a bit of handymanship about the village and cut away the jungle that lies here about.",
        ),
        says(
            "If you's is good with da machete Bwana, you's can get's some thatching spars and put them to use repairing the run-down village fence.",
        ),
    );
    cleanup.told = true;
    return heard && askAboutWork(talk);
};
