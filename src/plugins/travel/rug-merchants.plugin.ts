import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findNpc, findQuest } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from './fare';
import { rideBetween, rideCarpet } from './magic-carpets';

/**
 * The Rug Merchants of the Kharidian Desert, who sell rides on Ali Morrisane's magic carpets (magic-carpets.ts): 200 coins, and
 * nothing in the rider's hand (Jagex's Knowledge Base, article 2317, 11 November 2006). Their talk and their faces are OSRS's
 * (capture 328, and its wiki's Transcript:Rug Merchant); where a film of 10 March 2007 (YouTube, VXwMnz9tTUs, at 0:26) has
 * the same lines a word apart, they are the film's. OSRS's Gielinor is RuneScape here.
 *
 * Not here: the lower fares of a ring of charos(a) and of Rogue Trader, neither of which there is yet.
 */
const FARE = 200;

interface Station {
    name: string;
    offer: string[];
    /** Where one can go from here, by what the player asks for, and what they say then where the film has it otherwise. */
    routes: { to: string; option: string; said?: string }[];
    decline: string;
    /** What the merchant is doing here: `player` lines start with a `>`. */
    business: [mood: keyof typeof Mood, line: string][];
}

const NO_THANKS = "I don't want to travel there.";
const HALFWAY =
    "You see it's located halfway between Al Kharid, and the Menaphite cities and close enough to Nardah too, so we get more than enough traffic to keep the business running.";

/** By the merchant's own key. */
const STATIONS: Record<string, Station> = {
    'rs:rug_merchant': {
        name: 'shantay_pass',
        offer: [
            'From here you can travel to Uzer, the Bedabin camp or to the North of Pollnivneach.',
            'The second major carpet hub station, to the south of Pollnivneach is in easy walking distance from there.',
        ],
        routes: [
            { to: 'uzer', option: 'I want to travel to Uzer.' },
            { to: 'bedabin_camp', option: 'I want to travel to the Bedabin camp.', said: 'I want to travel to the Bedabin Camp.' },
            { to: 'pollnivneach_north', option: 'I want to travel to Pollnivneach.' },
        ],
        decline: "I don't want to travel any of those places.",
        business: [
            [
                'neutral',
                'Well this is a good position for desert traffic. Shantay seems to have a nice little money spinner setup, but I reckon, this could turn out even better.',
            ],
        ],
    },
    'rs:rug_merchant:2292': {
        name: 'bedabin_camp',
        offer: ['From here you can travel to the Shantay Pass.'],
        routes: [{ to: 'shantay_pass', option: 'Take me there.' }],
        decline: NO_THANKS,
        business: [
            [
                'neutral',
                "Well besides the obvious - looking after this station, I'm trying to figure out how these Tentis manage to cultivate such delicious pineapples.",
            ],
        ],
    },
    'rs:rug_merchant:2294': {
        name: 'pollnivneach_north',
        offer: ['From here you can travel to the Shantay Pass - the Southern gate of Al Kharid.'],
        routes: [{ to: 'shantay_pass', option: 'Take me to the Pass then.' }],
        decline: NO_THANKS,
        business: [
            ['neutral', 'Well Pollnivneach is the ideal location for setting up a carpet station.'],
            ['neutral', ">Why's that?"],
            ['neutral', HALFWAY],
        ],
    },
    'rs:rug_merchant:2293': {
        name: 'pollnivneach_south',
        offer: ['From here you can travel to Nardah and the Menaphite cities of Sophanem and Menaphos.'],
        routes: [
            { to: 'nardah', option: 'I want to travel to Nardah.' },
            { to: 'menaphos', option: 'I want to travel to Menaphos.' },
            { to: 'sophanem', option: 'I want to travel to Sophanem.' },
        ],
        decline: "I don't want to travel to any of those places.",
        business: [
            [
                'neutral',
                "I work here renting out magic carpets. I'm from Pollnivneach so it is a handy job, I don't have to commute too far to work every day.",
            ],
            ['neutral', ">So I suppose you're called Ali then."],
            ['neutral', 'Not the most remarkable of names, not that it matters, you see everyone in town knows me as Flash.'],
            ['neutral', '>Really?'],
            ['idle', 'No.'],
            ['idle', '>........'],
            ['idle', '.........'],
            ['neutral', '>Oh right.'],
        ],
    },
    'rs:rug_merchant:2296': {
        name: 'uzer',
        offer: ['You can travel from here back to the Shantay Pass.'],
        routes: [{ to: 'shantay_pass', option: 'That sounds good, take me there.' }],
        decline: NO_THANKS,
        business: [
            ['neutral', "You mightn't realise it, but this is quite a busy station."],
            ['neutral', '>Who would want to come here?'],
            [
                'neutral',
                'Well you for one, and besides that we get quite a few archaeologists from the dig site passing through to examine the golem.',
            ],
        ],
    },
    'rs:rug_merchant:3020': {
        name: 'nardah',
        offer: ['The carpets here will take you to the south of Pollnivneach.'],
        routes: [{ to: 'pollnivneach_south', option: "Let's go then." }],
        decline: NO_THANKS,
        business: [
            [
                'neutral',
                "Well I'd preferred to have been running one of the carpet stations at a hub such as Pollnivneach. I was a bit slow off the mark to get that gig though. Still business in Nardah isn't bad for a terminal. At least",
            ],
            ['neutral', 'people come here for the bank and to see the herbalist.'],
        ],
    },
    'rs:rug_merchant:2298': {
        name: 'sophanem',
        offer: ['The carpets here will take you to the south of Pollnivneach. Do you want to take a lift?'],
        routes: [{ to: 'pollnivneach_south', option: 'Pollnivneach will do.' }],
        decline: NO_THANKS,
        business: [
            ['laugh', "I look after the carpet station here. The place is a bit dead though. Ha! I'm just too much."],
            ['confused', '>What?'],
            ['neutral', 'You know, Sophanem, city of the dead and all that?'],
            ['idle', '>...'],
            ['neutral', "Aww come on, the joke wasn't that bad."],
            ['idle', '>...'],
        ],
    },
    'rs:rug_station_attendant': {
        name: 'menaphos',
        offer: ['The carpets here will take you to the south of Pollnivneach.'],
        routes: [{ to: 'pollnivneach_south', option: "Let's go then." }],
        decline: NO_THANKS,
        business: [
            [
                'neutral',
                'Until recently I was looking after one of the busiest carpet stations. But that all changed since Menaphos closed its gates.',
            ],
            ['neutral', 'Right now I have to fill my day trying to come up with reasons why Ali M should keep this place open.'],
            ['neutral', '>So have you come up with any good ideas then?'],
            [
                'neutral',
                'Not really. The only reason I have come up with to date is that by keeping the station open, people will become familiar with it.',
            ],
            ['neutral', 'Maybe once Menaphos opens her gates again, the station will make a fortune once more.'],
        ],
    },
};

/** Whether a quest keeps something from the player: only once the server has it, like every quest's lock. */
const lockedBy = (player: Player, quest: string): boolean =>
    findQuest(quest) !== null && !questStageReached(questProgressOf(player, quest), 'complete');

const THE_GOLEM = 'rs:the_golem';
const THE_TOURIST_TRAP = 'rs:the_tourist_trap';
const THE_FEUD = 'rs:the_feud';

/**
 * Where the merchant will fly the player. Uzer waits for The Golem even while there is no such quest: its merchant is only there
 * for one who has done it. The Bedabin camp asks for The Tourist Trap, and the rest for nothing (Jagex's article).
 */
const openTo = (player: Player, to: string): boolean => {
    if (to === 'uzer') {
        return findQuest(THE_GOLEM) !== null && !lockedBy(player, THE_GOLEM);
    }
    return to !== 'bedabin_camp' || !lockedBy(player, THE_TOURIST_TRAP);
};

const says = (lines: Station['business']): DialogueTree =>
    lines.map(([mood, line]) =>
        line.startsWith('>') ? (player: Player) => [Mood[mood], line.slice(1)] : (merchant: Npc) => [Mood[mood], line],
    );

const ALI_FIRST: Station['business'] = [
    ['neutral', '>Tell me about Ali Morrisane.'],
    ['shock', "What, you haven't heard of Ali M? Possibly the greatest salesman of the Kharidian empire if not all RuneScape?"],
];
const ALI: Station['business'] = [
    ['neutral', ">I can't say that I have, but he must be the ambitious type to try and set up his own airline."],
    [
        'neutral',
        "You know something, I reckon that he's trying to take on those gnomes at their own game and I'd bet good money that he'll probably win.",
    ],
    ['neutral', ">Hah? I think you've gone and lost me now."],
    ['neutral', 'You know those small little guys, not the dwarves now mind.'],
    ['neutral', ">Ya... gnomes, I'm with you that far."],
    ['neutral', 'Well they have already established an Airline, Gnome Air...'],
    ['neutral', '>Go on...'],
    [
        'neutral',
        "Anyway I think that Ali M's setup here will prove really successful and maybe once we're properly established we could try compete with those gnomes.",
    ],
    ['neutral', ">I'll watch this space."],
];
const ALI_KNOWN: Station['business'] = [
    ['neutral', '>Ah yes I remember him now, I went on a wild goose chase looking for his nephew.'],
    ['happy', 'Ha! No doubt old Ali M instigated the whole thing.'],
    ['neutral', '>I had a bit of fun though, the whole job was quite diverting.'],
    ['neutral', "There's never a dull moment around that man, he's always looking for a way to make a quick coin or two."],
];
const FLEET: Station['business'] = [
    ['neutral', '>Tell me about this Magic Carpet fleet.'],
    ['neutral', 'The latest idea from the great Ali Morrisane. Desert travel will never be the same again.'],
    ['neutral', '>So how does it work?'],
    ['neutral', 'The carpet or the whole enterprise?'],
];
const THE_CARPET: Station['business'] = [
    ['neutral', '>Tell me about how the carpet works.'],
    [
        'neutral',
        "I'm not really too sure, it's just an enchanted rug really, made out of special Ugthanki hair. It flies to whatever destination its owner commands.",
    ],
    ['neutral', '>Are they for sale then?'],
    ['neutral', "Do you think I'm mad? Do you think that Ali Morrisane would throw his magic carpet monopoly away?"],
    ['neutral', '>Well perhaps if I offered the right price?'],
    [
        'neutral',
        "Not a hope. Could you imagine the mess there'd be if people were constantly zooming through Al Kharid and Pollnivneach? It would be chaos. This way, we can keep the carpet traffic outside towns and other busy places.",
    ],
    ['neutral', '>I suppose getting stuck in a carpet jam could get a bit tiresome.'],
    ['neutral', 'Just think of the friction burns you would get if you were in a carpet crash.'],
];
const THE_ENTERPRISE: Station['business'] = [
    ['neutral', '>Tell me about the enterprise then.'],
    [
        'neutral',
        "It's quite simple really, Ali Morrisane has hired myself and a few others to set up carpet stations at some of the desert's more populated places and run flights between the stations.",
    ],
    ['neutral', '>So why has he limited the service to just the desert?'],
    [
        'neutral',
        "I don't think Ali is prepared to take on Gnome Air just yet, their gliders are much faster than our carpets, besides that I think we are in the short haul business, something that would only work in harsh conditions like",
    ],
    ['neutral', 'the desert.'],
    ['neutral', '>Why is that?'],
    [
        'neutral',
        "I suppose because people would just walk. Getting lost isn't too much of a problem generally, but it's a different matter when you're in the middle of the Kharidian desert with a dry waterskin and no idea",
    ],
    ['neutral', 'which direction to go in.'],
    ['neutral', ">You're right I guess. How's the business going then?"],
    [
        'neutral',
        'Not too bad, the hubs are generally quite busy. But the stations in Uzer and the Bedabin camp could do with a bit more traffic.',
    ],
    ['neutral', '>A growth market I guess.'],
];
const MONKEY: Station['business'] = [
    ['neutral', '>Is that your pet monkey nearby?'],
    ['neutral', "He's his own monkey, he does whatever suits him, a total nuisance."],
    ['neutral', '>I detect a degree of hostility being directed towards the monkey.'],
    [
        'neutral',
        "I shouldn't say this really, but sometimes I begin to question some of Ali Morrisane's ideas, he says that associating a monkey with any product will increase sales. I just don't know, what will be next?",
    ],
    ['quiz', '>Frogs?'],
    ['neutral', "I doubt it, amphibians don't have the same cutesy factor as monkeys."],
    ['neutral', ">I'm confused. I thought you didn't like monkeys."],
    ['neutral', "I don't dislike monkeys, it's just that monkey. I don't know, I might just be paranoid but I think he's... well... evil."],
    ['neutral', '>Hmmm... Interesting.'],
];
const FEZ: Station['business'] = [
    ['neutral', '>Where did you get that hat?'],
    [
        'neutral',
        "My fez? I got it from Ali Morrisane, it's a uniform of sorts, apparently it makes us more visible, but I'm not too sure about it.",
    ],
    ['neutral', '>Well it is quite distinctive.'],
    [
        'neutral',
        "Do you like it? I haven't really made my mind up about it yet. You see it's not all that practical for desert conditions.",
    ],
    ['neutral', '>How so?'],
    ['neutral', "Well it doesn't keep the sun out of my eyes and after a while sitting out in the desert they really begin to burn."],
];

type Topic = 'ride' | 'ali' | 'fleet' | 'questions' | 'done';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const station = STATIONS[(player.getMorphedNpcDetails(npc) ?? findNpc(npc.key))?.key ?? npc.key];
    if (!station) {
        return;
    }
    const participants = [player, { npc, key: 'merchant' }];
    const say = (tree: DialogueTree): Promise<unknown> => dialogue(participants, tree);
    /** Shows a menu, after some lines, and gives the choice; the first of them unless one is made. */
    const ask = async <T>(before: DialogueTree, choices: [option: string, choice: T][]): Promise<T | undefined> => {
        let chosen: T | undefined;
        await say([...before, options => choices.flatMap(([option, choice]) => [option, [execute(() => (chosen = choice))]])]);
        return chosen;
    };

    const ride = async (): Promise<void> => {
        const routes = station.routes.filter(({ to }) => openTo(player, to) && rideBetween(station.name, to));
        const route = await ask<Station['routes'][number] | null>(
            station.offer.map(line => (merchant: Npc) => [Mood.neutral, line]),
            [...routes.map((each): [string, Station['routes'][number]] => [each.option, each]), [station.decline, null]],
        );
        if (route === undefined) {
            return;
        }
        if (route === null) {
            await say([
                player => [Mood.bored, station.decline],
                merchant => [Mood.neutral, "Fair enough, magic carpet travel isn't for everyone. Enjoy the walk."],
            ]);
            return;
        }
        // UNVERIFIED (CW-70): the merchant's line at the full fare, which on the film goes on "normally it's 200 gold per journey, but
        // for you, I'll let you go for 100."; and what is said to one with a weapon in hand, or too few coins, which are 2009scape's
        const fare = `There is a fare for this service you know - it's ${FARE} gold per journey.`;
        const paying = await say([player => [Mood.neutral, route.said ?? route.option], merchant => [Mood.neutral, fare]]);
        if (!paying) {
            return;
        }
        if (player.getEquippedItem('main_hand')) {
            player.sendMessage('You must unequip all your weapons before you can fly on a carpet.');
            return;
        }
        if (coinsHeld(player) < FARE) {
            await say([merchant => [Mood.neutral, `A travel on one of my rugs costs ${FARE} gold coins.`]]);
            return;
        }
        const paid = await say([player => [Mood.neutral, 'Here you go.']]);
        if (!paid || coinsHeld(player) < FARE || player.getEquippedItem('main_hand')) {
            return;
        }
        payCoins(player, FARE);
        await rideCarpet(player, station.name, route.to);
    };

    let topic = await ask<Topic>(
        [
            player => [Mood.neutral, 'Hello.'],
            merchant => [Mood.neutral, "Greetings, desert traveler. Do you require the services of Ali Morrisane's flying carpet fleet?"],
        ],
        [
            ['Yes please.', 'ride'],
            ['Tell me about Ali Morrisane.', 'ali'],
            ['Tell me about this magic carpet fleet.', 'fleet'],
            ['I have some questions.', 'questions'],
            ['No thanks.', 'done'],
        ],
    );
    let asked = 'Yes please.';
    while (topic) {
        if (topic === 'done') {
            await say([merchant => [Mood.neutral, 'Come back anytime.']]);
            return;
        }
        if (topic === 'ride') {
            if (await say([player => [Mood.happy, asked]])) {
                await ride();
            }
            return;
        }
        let told: DialogueTree;
        if (topic === 'ali') {
            told = says([...ALI_FIRST, ...(questStageReached(questProgressOf(player, THE_FEUD), 'complete') ? ALI_KNOWN : ALI)]);
        } else if (topic === 'fleet') {
            const about = await ask(says(FLEET), [
                ['Tell me about how the carpet works.', THE_CARPET],
                ['Tell me about the enterprise then.', THE_ENTERPRISE],
            ]);
            if (!about) {
                return;
            }
            told = says(about);
        } else {
            const about = await ask<Station['business']>(
                [player => [Mood.neutral, 'I have some questions.'], merchant => [Mood.neutral, "I'll try help you as much as I can."]],
                [
                    ['What are you doing here?', [['neutral', '>What are you doing here?'], ...station.business]],
                    ['Is that your pet monkey nearby?', MONKEY],
                    ['Where did you get that hat?', FEZ],
                ],
            );
            if (!about) {
                return;
            }
            told = says(about);
        }
        const just = topic;
        asked = 'I want to travel by magic carpet.';
        topic = await ask<Topic>(
            told,
            (
                [
                    ['I want to travel by magic carpet.', 'ride'],
                    ['Tell me about Ali Morrisane.', 'ali'],
                    ['Tell me about this magic carpet fleet.', 'fleet'],
                    ['I have some questions.', 'questions'],
                    ["Thanks, I'm done here.", 'done'],
                ] as [string, Topic][]
            ).filter(([, each]) => each === 'questions' || each !== just),
        );
    }
};

/**
 * The merchants outside Sophanem and Menaphos are only there for a player whose ics_ent_open says so, which Icthlarin's Little
 * Helper sets. Until there is such a quest it is set for everyone: Jagex's article asks no quest for either ride.
 */
// UNVERIFIED (CW-71): the RuneScape wiki of August 2007 wants the quest for Sophanem, and OSRS for both. A film of 2006 of the merchant
// south of Pollnivneach, asked by one who has not done it, would settle it
const ICS_ENT_OPEN = 395;
const ICTHLARINS_LITTLE_HELPER = 'rs:icthlarins_little_helper';
const onLogin: playerInitActionHandler = ({ player }) => {
    if (!findQuest(ICTHLARINS_LITTLE_HELPER)) {
        setVarbit(player, ICS_ENT_OPEN, 1);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rug_merchants',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: Object.keys(STATIONS),
            options: 'talk-to',
            walkTo: true,
            mayPass: true,
            // Behind any quest that speaks through them
            priority: -20,
            handler: talk,
        },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
