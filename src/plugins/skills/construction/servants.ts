import type { Player } from '@engine/world/actor/player/player';
import type { HiredServant, OwnedHouse, OwnedRoom } from './owned-house';
import { piecesOf } from './rooms';

/**
 * The five servants (Jagex's manual, article 2576, 2 November 2006: levels, wages and who goes to the sawmill). How much each carries is the RuneScape
 * wiki's Servant of 11 June 2007.
 *
 * UNVERIFIED (MF-138): how long a trip takes, and that wages are due after eight, which that wiki has as seven: the OSRS wiki's. The lines are its
 * transcripts'; where it has none for one of them, the butler's stand in, or 2009scape's. A film of 2006-07 of each sent out would settle them.
 */
export interface Servant {
    key: string;
    npc: string;
    /** What poh_servant_type holds for them, which keeps them from the guild's rooms for who has hired them. */
    type: number;
    level: number;
    wages: number;
    capacity: number;
    tripTicks: number;
    sawmill: boolean;
    bows: boolean;
    says: {
        offer: string;
        skills: string[];
        past: string[];
        tooLow: (level: number) => string;
        noCash: string;
        hired: string;
    } & HomeLines;
}

interface HomeLines {
    atYourService: string;
    rang: string;
    takeToBank: string;
    bringWhat: string;
    noneInBank: string;
    handMeLogs: string;
    offerBank: string;
    offerBankOrMill: string;
    fee: (coins: string) => string;
    sent: string;
    back: string;
    greets: string;
    wages: string;
    paid: string;
    fired: string;
}

/** "sir" and "madam" stand in the lines as {sir}. */
export const forWhom = (line: string, { appearance }: Player): string => {
    const sir = appearance.gender === 0 ? 'sir' : 'madam';
    return line.replace(/\{sir\}/g, sir).replace(/\{Sir\}/g, sir[0].toUpperCase() + sir.slice(1));
};

export const TRIPS_A_WAGE = 8;

const THE_BUTLERS: Omit<HomeLines, 'wages'> = {
    atYourService: 'Yes, {sir}?',
    rang: 'You rang, {sir}?',
    takeToBank: 'Hand me whatever you want taken to the bank.',
    bringWhat: 'Certainly, {sir}. If {sir} would simply tell me the items required?',
    noneInBank: "You don't seem to have any of those in the bank.",
    handMeLogs: 'Certainly, {sir}. If {sir} would care to give me the logs?',
    offerBank: 'Shall I take that to the bank, {sir}?',
    offerBankOrMill: 'Shall I take that to the bank or to the sawmill, {sir}?',
    fee: coins => `The sawmill's fee would be ${coins}, {sir}.`,
    sent: 'Very good, {sir}.',
    back: 'Your goods, {sir}.',
    greets: 'Very good, {sir}.',
    paid: 'Thank you, {sir}.',
    fired: 'Very well, {sir}.',
};
const wagesLine = (wages: number): string => `If you do not pay me I will have to give you my notice, {sir}. My fee is ${wages} coins.`;

export const SERVANTS: Servant[] = [
    {
        key: 'rick',
        npc: 'rs:rick',
        type: 1,
        level: 20,
        wages: 500,
        capacity: 6,
        tripTicks: 100,
        sawmill: false,
        bows: false,
        says: {
            ...THE_BUTLERS,
            offer: "'Allo mate! Got a job going? Only 500 coins!",
            skills: [
                "I'm a great cook, me! I used to work with a rat-catcher, I used to cook for him. There's a dozen different ways you can cook rat!",
            ],
            past: [
                "Well, city warder Bravek once threw a chair at me and yelled at me to get him a hangover cure. So I made it and I think it worked, 'cause then he threw another chair at me and that one hit!",
            ],
            tooLow: () => "Sorry mate, but I'm not allowed to work for anyone without level 20 Construction. It's a safety 'azard!",
            noCash: "Nice try, mate, but I don't start work without cash up front.",
            hired: 'Cheers, mate! Look forward to working with you!',
            wages: wagesLine(500),
        },
    },
    {
        key: 'maid',
        npc: 'rs:maid',
        type: 3,
        level: 25,
        wages: 1000,
        capacity: 10,
        tripTicks: 50,
        sawmill: false,
        bows: true,
        says: {
            ...THE_BUTLERS,
            offer: "Oh! Please hire me, {sir}! I'm very good, well, I'm not bad, and my fee's only 1000 coins.",
            skills: [
                "Well, I can, um. I can cook meals and make tea and everything, and I can even take things to and from the bank for you. I won't make any mistakes this time and everything will be fine!",
            ],
            past: [
                "Oh! Oh! I, well, I, er. It wasn't really my fault, I mean, it was, but not really. I mean, how was I to know that that plate was so valuable? It was just lying around and I don't know art, it just looked like a pretty pattern and",
                "I just had to use it because there weren't enough plates. And no one had told me that Dennis was off sick and hadn't fed the dogs so I wasn't expecting them to jump up at me when I was carrying the food and it, it",
                "went all over the place, gravy and potatoes and bits of fine porcelain and I'm so sorry. It won't happen again, I promise.",
            ],
            tooLow: () =>
                "Oh! Oh dear! I'm terribly sorry, {sir}, but I'm not allowed to work for anyone unless they have level 25 Construction. If a house is poorly made I might damage it by mistake!",
            noCash: "Oh... I'm terribly sorry, {sir}, but I'd really prefer to be paid before I start work.",
            hired: 'Oh! Oh, thank you {sir}, thank you!',
            wages: wagesLine(1000),
        },
    },
    {
        key: 'cook',
        npc: 'rs:cook:4239',
        type: 5,
        level: 30,
        wages: 3000,
        capacity: 16,
        tripTicks: 28,
        sawmill: true,
        bows: true,
        says: {
            ...THE_BUTLERS,
            offer: "You're not aristocracy but I suppose you'd do. Do you want a good cook for 3000 coins?",
            skills: ['I am the finest cook in all Gielinor! I can also make good time going to the bank or the sawmill.'],
            past: [
                'I used to be the cook for the old Duke of Lumbridge. Visiting dignitaries praised me for my fine banquets!',
                'But then someone found a rule that said that only one family could hold that post.',
                "Overnight I was fired and replaced by some fool who can't even bake a cake without help!",
            ],
            tooLow: () => "Hmph! I don't work for just anyone, you know! I refuse to work for someone who's below level 30 Construction!",
            noCash: 'Are you having a laugh? No cash up front, no cook.',
            hired: 'Alright, {sir}. I can start work immediately.',
            wages: wagesLine(3000),
        },
    },
    {
        key: 'butler',
        npc: 'rs:butler',
        type: 6,
        level: 40,
        wages: 5000,
        capacity: 20,
        tripTicks: 20,
        sawmill: true,
        bows: true,
        says: {
            ...THE_BUTLERS,
            offer: 'Good day, {sir}. Would {sir} care to hire a good butler for 5000 coins?',
            skills: [
                "I can fulfill all {sir}'s domestic service needs with efficiency and impeccable manners. I hate to boast, but I can say with confidence that no mortal can make trips to the bank or sawmill faster than I!",
            ],
            past: [
                'From a humble beginning as a dish-washer I have worked my way up through the ranks of domestic service in the households of nobles from Varrock and Ardougne. As a life-long servant I have naturally',
                'suppressed any personality of my own and trained myself never to use the second person when talking to a superior. I have usually worked in the large households of the aristocracy, but now that such a large',
                'number of private persons are building their own houses I decided to offer them my services.',
            ],
            tooLow: () =>
                'I must respectfully decline, {sir}. I offer a very exclusive service and will only work for people with over level 40 Construction.',
            noCash: 'I regret that I cannot agree to begin my duties until I have been paid.',
            hired: 'Thank you, {sir}. I can start work immediately.',
            wages: wagesLine(5000),
        },
    },
    {
        key: 'demon_butler',
        npc: 'rs:demon_butler',
        type: 8,
        level: 50,
        wages: 10_000,
        capacity: 26,
        tripTicks: 12,
        sawmill: true,
        bows: true,
        says: {
            ...THE_BUTLERS,
            offer: 'Greetings! I am Alathazdrar, butler to the Demon Lords, and I offer thee my services for a mere 10000 coins!',
            skills: [
                'I have learned my trade under the leash of some of the harshest masters of the Demon Dimensions. I can cook to satisfy the most infernal stomachs, and fly on wings of flame to deposit thine items in the bank or bring',
                'planks from the sawmill in seconds.',
            ],
            past: [
                'For millennia I have served and waited on the mighty Demon Lords of the Infernal Dimensions. I began as a humble footman in the household of Lord Thammaron, and for several centuries I was the private valet to',
                'Delrith. I have also worked in the Grim Underworld, escorting the souls of the dead to their final abodes. But the incessant shadows and hellfire weary me, so I have come to serve mortal masters in the realms of light.',
            ],
            tooLow: level =>
                `You, a mere mortal with level ${level} Construction, wish to employ ME, butler to Great Ones of the Outer Darkness? Ha ha ha! I refuse to work for anyone below level 50 Construction.`,
            noCash: 'I regret, Master, that I must insist on payment up front.',
            hired: 'I shall devote my every art to thy service, my Master.',
            takeToBank: 'Give any item to me, and I shall take it swiftly to the bank where it will be safe from thieves and harm.',
            bringWhat: 'What item dost thou desire, Master?',
            noneInBank: 'My lord, I cannot conjure items out of the air. You do not have any of those items in your bank!',
            handMeLogs: 'Give me some logs and I will bound to the sawmill in mighty demonic strides!',
            back: 'Master, I have returned with what you asked me to retrieve.',
            greets: 'Yes, Master. I shall spread the aura of thy hospitality to all visitors!',
            wages: 'Master, if thou desirest my continued service, thou must render unto me the 10,000 coins that are due me!',
            paid: 'Thank you, Master. Thou hast my unfailing service.',
            fired: 'If thou hast no further need of my service, I shall find some mortal more deserving!',
        },
    },
];
export const servantOf = ({ kind }: HiredServant): Servant => SERVANTS.find(({ key }) => key === kind)!;

const BEDROOM = 'bedroom';
const BED = 'bed';

/**
 * The servant's room: "a servant will automatically take the second-best bedroom, leaving the best for yourself" (the OSRS wiki's Transcript:Chief
 * servant). Two bedrooms with beds are the least there must be (the manual, article 2576).
 */
export const servantsRoom = ({ rooms }: Pick<OwnedHouse, 'rooms'>): OwnedRoom | undefined => {
    const beds = piecesOf(BEDROOM, BED).map(({ key }) => key);
    const worth = ({ pieces }: OwnedRoom): number => beds.indexOf(pieces[BED]);
    return rooms.filter(({ kind, pieces }) => kind === BEDROOM && pieces[BED]).sort((one, other) => worth(other) - worth(one))[1];
};

/** What is fetched from the bank, by the names the list has it under. */
export const MATERIALS: [label: string, item: string][] = [
    ['Wooden planks', 'rs:plank'],
    ['Oak planks', 'rs:oak_plank'],
    ['Teak planks', 'rs:teak_plank'],
    ['Mahogany planks', 'rs:mahogany_plank'],
    ['Soft clay', 'rs:soft_clay'],
    ['Limestone brick', 'rs:limestone_brick'],
    ['Steel bar', 'rs:steel_bar'],
    ['Cloth', 'rs:bolt_of_cloth'],
    ['Gold leaf', 'rs:gold_leaf:8784'],
    ['Marble block', 'rs:marble_block'],
    ['Magic housing stone', 'rs:magic_stone:8788'],
];
