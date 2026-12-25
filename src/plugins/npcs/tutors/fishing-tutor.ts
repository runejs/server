import { give, hasRoom, placeOf } from './gifts';
import { ICONS, type Talk, box, goodbye, player, tutor } from './talk';

/** Finlay, mending his nets by the river south of Lumbridge. */

const NET = 'rs:small_fishing_net';

/** "He will provide anyone with a small net if they have mislaid theirs" (Jagex, October 2006). TU-2: both lines. */
const net = async (talk: Talk): Promise<void> => {
    if (placeOf(talk.player, NET)) {
        await talk.say(tutor('I see you already have a net.'));
    } else if (hasRoom(talk.player)) {
        give(talk.player, NET);
        await talk.say(tutor("Ah, you've lost your net have you? Have another!"));
    }
};

/** TU-1, but for the icon's box and how to fish, TU-2. */
const basics = async (talk: Talk): Promise<void> => {
    await talk.say(player('Can you teach me the basics of fishing please?'));
    await net(talk);
    await talk.say(
        box(
            ICONS.fishing,
            "Look for this icon on the minimap to find fishing spots, they will move as the fish swim around so you can't be lazy.",
        ),
        tutor("Ahoy, to fish, you click on the shrimp fishin' spot while ye'r carrying a net."),
        player('I see... is that it?'),
        tutor("There's far more as you progress - not just shrimps. You get more equipment, bigger fish and other things too..."),
        tutor(
            "When you have a full inventory, you can cook it or take it to the bank. You can find a bank on the roof of the castle in Lumbridge and a cookin' range in the castle kitchen.",
        ),
    );
    if (!talk.hasStarted('rs:fishing_contest')) {
        await talk.say(
            tutor(
                "Arrr.. if yer lookin' fer quests you should head over to the Mountain Dwarf who lies north-west of Taverley and have a chat with him, I'm sure he can point you in the right direction.",
            ),
        );
    }
};

/** TU-2. */
const tips = async (talk: Talk): Promise<void> => {
    await talk.say(player('I already know about the basics of fishing, got any tips?'));
    await net(talk);
    await talk.say(
        tutor('Arrr, chose carefully where and what you fish, you can get different fish in different places throughout the land.'),
        tutor(
            "Make sure you hang on to your fish, don't throw them away as you can get valuable cooking experience from them, gar! Look out for other things too...",
        ),
        tutor('Then of course there is always the trawler...'),
        tutor(
            'If you venture to Port Khazard north of Yanille and speaks to me cabin boy Murphy, he can let you and a bunch of friends use his trawler to fish with... Just make sure you take a bailing bucket or two.',
        ),
    );
};

/** TU-2. */
const advanced = async (talk: Talk): Promise<void> => {
    await talk.say(player('Any advice for an advanced fisher?'));
    await net(talk);
    await talk.say(
        tutor(
            "Aye, as you get better and better you'll find that you can fish for things like Tuna and Swordfish. These be very good for combat.",
        ),
        tutor(
            "Of course, after that you will get Shark, and if you venture out onto the Trawler from Port Khazard, you can then get Manta Ray or Sea Turtle, very good eatin' on one of them.",
        ),
        tutor(
            'You can also use a fishing potion if you can get your hands on one and just need that little edge.. ask someone who is familiar with herblore.',
        ),
        tutor('Now.. quests...'),
        tutor(
            !talk.hasStarted('rs:sea_slug_quest')
                ? 'Head over to south of the Legends Guild and East of Ardougne and find Caroline. This will have you investigating some strange happenings on the fishing platform.'
                : !talk.hasStarted('rs:tai_bwo_wannai_trio')
                  ? 'Head over to Tai Bwo Wannai Village on the Isle of Karamja and speak to Timfraku to solve a strange mystery.'
                  : "Can't rightly say's there's any I know of that you could handle at the moment, but come back when you're a bit more experienced and I'm sure I can give you a clue.",
        ),
    );
};

/** TU-1, the lobster pots and harpoons TU-2. */
const fish: Record<'small' | 'big' | 'rod' | 'pot' | 'harpoon', (talk: Talk) => Promise<void>> = {
    small: talk =>
        talk.say(
            box(NET, "Ahoy, small net fishin' you can do just south of Draynor Village and in these very spots here. Aye."),
            box('rs:raw_shrimp', "Shrimp and anchovies can be caught with your small fishin' net."),
        ),
    big: talk =>
        talk.say(
            box(
                'rs:big_fishing_net',
                'Aye, you can net yourself some big fish in Catherby, which is a good place to fish for most things, Gar!',
            ),
            box(
                'rs:raw_mackerel',
                "Mackrel and Cod will form the backbone of your catch when big net fishin'.. except for the added extras...",
            ),
            tutor("Some rich rewards for big net fishin', make sure you be using a big net fishing spot though..."),
        ),
    rod: talk =>
        talk.say(
            box(
                'rs:fishing_rod',
                "Aye, rod fishin' can be practiced here at these spots, as well as south of Draynor Village and in the Lumbridge river, depending upon your experience. You can get bait at any fishin' shop, there be one in Port Sarim.",
            ),
            box('rs:raw_pike', 'With a rod you can catch pike, sardines and herring. Good eating on them.'),
            box('rs:fly_fishing_rod', "The art of fly fishin' can be done in rivers, so the Lumbridge river here would suffice."),
            box('rs:raw_salmon', 'Aye, you can catch yourself a delicious trout or salmon.'),
        ),
    pot: talk =>
        talk.say(
            box('rs:lobster_pot', 'Arrr, Lobster pots can be used from the pier on the island of Karamja.'),
            box('rs:raw_lobster', "In Lobster pots you can catch lobsters. They're tasty after thems cooked."),
            player('Is that all?'),
        ),
    harpoon: talk =>
        talk.say(
            box('rs:harpoon', 'Arrr, you can also use your harpoon from the pier on the island of Karamja.'),
            box('rs:raw_swordfish', 'With it you can catch Tuna and Swordfish.'),
            box('rs:raw_shark', '... and shark.'),
            tutor("Ahoy, there's also the fishin' guild if ya skilled enough, you can find it south west of Seers' Village."),
        ),
};

/** TU-3: from which level the pots and the harpoon are on the menu, and up to which the small net. */
const differentFish = async (talk: Talk): Promise<void> => {
    await talk.say(player('Tell me about different fish.'));
    const level = talk.level('fishing');
    for (;;) {
        const topic = await talk.ask<keyof typeof fish | null>([
            ...(level < 39 ? ([['Small Net Fish', 'small']] as const) : []),
            ['Big Net Fish', 'big'],
            ['Rod and Fly Fishing', 'rod'],
            ...(level >= 25 ? ([['Lobster pot', 'pot']] as const) : []),
            ...(level >= 39 ? ([['Harpoon Fish', 'harpoon']] as const) : []),
            ['Tell me about...', null],
        ]);
        if (!topic) {
            return;
        }
        await fish[topic](talk);
    }
};

/** The members' answers, as our world is one. TU-2, the herring TU-1; TU-3. */
const whereAndWhat = async (talk: Talk): Promise<void> => {
    await talk.say(player('Where and what should I fish?'));
    if (talk.level('fishing') < 10) {
        await talk.say(
            tutor(
                'A young and enthusiastic fisher. Try south of Draynor Village or the pier on the island of Karamja to fish for Shrimp at level 1 or Sardines at level 5. Aye, me parrot concurs.',
            ),
            player('What parrot?'),
            tutor('Me parrot Percy on me shoulder thar! Arr!'),
            player('Oookay...sure, a parrot, on your shoulder.'),
            tutor('Arrr!'),
        );
        return;
    }
    await talk.say(
        tutor(
            talk.byLevel('fishing', [
                [10, "Herrin' can be fished from Catherby and some other places when you reach level 10."],
                [16, 'You can use a big net to catch Mackerel from Catherby when you reach level 16.'],
                [23, 'Cod can be fished from Catherby and some other places once you reach level 23.'],
                [28, "You can use your fishin' rod and some bait to catch Slimy Eel in the swamps at level 28."],
                [38, "You can use your fishin' rod and some bait to catch Cave Eel in the caves below Lumbridge Swamp at level 38."],
                [46, 'Bass can be caught at level 46 in your big net if you wander along to Catherby.'],
                [
                    50,
                    "Tuna and Swordfish can be harpooned - if you're good enough - from the thrivin' fishing village of Catherby, or if you can get in try the Fishin' Guild. Level 35 for Tuna and 50 for Swordfish.",
                ],
            ]),
        ),
    );
    if (talk.level('fishing') >= 50) {
        await talk.say(
            tutor(
                "You can also go talk to Murphy and see if you can use his trawler to catch Manta Ray and Sea Turtle if you're really good... Gar!",
            ),
        );
    }
};

export const fishingTutor = async (talk: Talk): Promise<void> => {
    for (;;) {
        const topic = await talk.ask([
            talk.byLevel('fishing', [
                [1, ['Can you teach me the basics of fishing please?', basics]],
                [29, ['I already know about the basics of fishing, got any tips?', tips]],
                [39, ['Any advice for an advanced fisher?', advanced]],
            ]),
            ['Tell me about different fish.', differentFish],
            ['Where and what should I fish?', whereAndWhat],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === goodbye) {
            return;
        }
    }
};
