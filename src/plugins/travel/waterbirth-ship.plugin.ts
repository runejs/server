import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { tabIndex } from '@engine/interface/interface-state';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { ASKS_HUNTER, NOT_OF_THE_COUNCIL, greetsHunter, greetsTribe } from '@plugins/quests/the-fremennik-trials/jarvald';
import { fremennikName, isFremennik, isUnderWay } from '@plugins/quests/the-fremennik-trials/stages';
import { coinsHeld, payCoins } from './fare';
import { type Voyage, setSail } from './ship';

/**
 * Jarvald's boat between Rellekka and Waterbirth Island: 1,000 coins there and back "as an Outlander", and free after The
 * Fremennik Trials; one who has sailed once has him on a right-click as well (Jagex's Knowledge Base, article 2593, 4 March 2007).
 * His talk is the OSRS wiki's Transcript:Jarvald; the fare, the box on arriving and what he says then are on a film of 30 December
 * 2006 too (YouTube, zitGNbm3N84). The crossing is OSRS's, recorded (capture 86): its own screen, the short jingle, seven ticks.
 *
 * What he says to a Fremennik, by the name they were given, is with that quest (jarvald.ts).
 */
const FARE = 1000;

const JARVALD_AT_RELLEKKA = ['rs:jarvald', 'rs:jarvald:2437'];
const JARVALD_ON_THE_ISLAND = 'rs:jarvald:2438';
/** Not 0, and Jarvald at Rellekka has the Travel option (Jagex's dag_island_quick_travel). */
const QUICK_TRAVEL = 814;
const HAS_SAILED = 'sailedToWaterbirth';

/** The northern sea, on which each way has its own movement of the ship. */
const NORTHERN_SEA = 224;
export const SHIP = 6;
export const CROSSING = {
    journey: NORTHERN_SEA,
    jingle: 'rs:sailing_journey_short',
    leftOpen: new Set([tabIndex.friends, tabIndex.ignores, tabIndex.music]),
    delay: 6,
} as const;
/** 2344 in all eight recorded (cap1768 t1814, cap91 t6807). */
const TO_THE_ISLAND: Voyage = {
    ...CROSSING,
    ship: { child: SHIP, animation: 2344 },
    place: 'Waterbirth Island',
    destination: new Position(2543, 3760, 0),
};
// UNVERIFIED (CW-74): the tile at Rellekka, which is 2009scape's. A recording or a film of the way back would settle it.
// Its movement is by name alone, Jagex's dagganoth_shipjourney_to_rellekka.
const TO_RELLEKKA: Voyage = {
    ...CROSSING,
    ship: { child: SHIP, animation: 2345 },
    place: 'Rellekka',
    destination: new Position(2620, 3685, 0),
};

const say = (player: Player, npc: Npc | string, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'jarvald' }], tree);

/** He asks whether they are ready to leave, and sails them if they are: all there is to his Travel option. */
const offerPassage: npcInteractionActionHandler = async ({ player, npc }) => {
    const free = isFremennik(player);
    const question = free
        ? `Of course, ${fremennikName(player)}! Your presence is more than welcome on this cull! You wish to leave now?`
        : 'So do you have the 1,000 coins for my service, and are you ready to leave now?';
    let going = false;
    await say(player, npc, [
        jarvald => [Mood.quiz, question],
        options => [
            'YES',
            [execute(() => (going = true))],
            'NO',
            [
                player => [Mood.neutral, 'No, actually I have some stuff to do here first.'],
                jarvald => [Mood.neutral, 'As you wish. Come and see me when your bloodlust needs sating.'],
            ],
        ],
    ]);
    if (!going) {
        return;
    }
    if (!free) {
        if (coinsHeld(player) < FARE) {
            // UNVERIFIED (CW-74): the line, 2009scape's. A film of 2006 of one without the coins would settle it.
            await say(player, npc, [player => [Mood.sad, "Sorry, I don't have enough coins."]]);
            return;
        }
        payCoins(player, FARE);
    }
    player.savedMetadata[HAS_SAILED] = true;
    setVarbit(player, QUICK_TRAVEL, 1);
    if ((await setSail(player, TO_THE_ISLAND, null)) && !free) {
        await say(player, JARVALD_ON_THE_ISLAND, [
            jarvald => [
                Mood.neutral,
                'I suggest you head to the cave with some urgency outerlander, the cold air out here might be too much for the likes of you...',
            ],
        ]);
    }
};

type Topic = 'island' | 'come' | 'hat' | 'bye';
const TOPICS: [option: string, topic: Topic][] = [
    ['Waterbirth Island?', 'island'],
    ['Can I come?', 'come'],
    ['Nice hat!', 'hat'],
    ["Ok, 'bye.", 'bye'],
];

const talkAtRellekka: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    if (isFremennik(player)) {
        if (await greetsTribe(player, npc)) {
            await offerPassage(action);
        }
        return;
    }
    /** Shows a menu after some lines, and gives what was chosen: nothing if they left it. */
    const ask = async (before: DialogueTree, topics: typeof TOPICS): Promise<Topic | undefined> => {
        let chosen: Topic | undefined;
        await say(player, npc, [...before, options => topics.flatMap(([option, topic]) => [option, [execute(() => (chosen = topic))]])]);
        return chosen;
    };

    let doing = false;
    await say(player, npc, [
        ...(isUnderWay(player)
            ? NOT_OF_THE_COUNCIL
            : [
                  jarvald => [
                      Mood.neutral,
                      'What do you want from me outerlander? It is our policy not to associate with those not of our tribe.',
                  ],
              ]),
        options =>
            titled('What would you like to ask about?', [
                'Where is your chieftain?',
                [
                    player => [
                        Mood.quiz,
                        'Where is your chieftain? I find it highly discriminatory to refuse to talk to someone on the grounds that they are not part of your tribe.',
                    ],
                    jarvald => [
                        Mood.neutral,
                        "I don't rightly understand your speech outerlander, but my loyalty is with Chieftain Brundt.",
                    ],
                    jarvald => [
                        Mood.neutral,
                        'He resides in our longhall; it is the large building over there, you should speak to him for he speaks for us all.',
                    ],
                ],
                'What Jarvald is doing.',
                [execute(() => (doing = true))],
                'Nothing',
                [player => [Mood.neutral, "Actually, I don't think I have anything to speak to you about..."]],
            ]),
    ]);
    if (!doing) {
        return;
    }
    let topic = await ask(
        [
            player => [Mood.quiz, 'So what are you doing here?'],
            jarvald => [
                Mood.neutral,
                'This should not concern you, outerlander. I am awaiting other Fremenniks to join me on an expedition to Waterbirth Island.',
            ],
        ],
        TOPICS,
    );
    if (topic === 'island') {
        topic = await ask(
            [
                jarvald => [Mood.neutral, 'It is a small crescent-shaped island just north-west of here, outerlander.'],
                jarvald => [
                    Mood.neutral,
                    'We have many legends about it, such as the tale of the broken sky, and the day of the green seas.',
                ],
                jarvald => [
                    Mood.neutral,
                    'The reason I am travelling there is more serious Fremennik business, however. I doubt an outerlander would be interested.',
                ],
            ],
            TOPICS.filter(([, each]) => each !== 'island'),
        );
    }
    if (topic === 'hat') {
        await say(player, npc, [
            player => [Mood.happy, "Hey, I have to say, that's a fine looking hat you are wearing there."],
            jarvald => [Mood.neutral, 'It is actually a helm, outerlander, but the sentiment is appreciated nonetheless.'],
        ]);
    } else if (topic === 'bye') {
        await say(player, npc, [player => [Mood.neutral, 'Wow, you Fremenniks sure know how to party. Well, see ya around.']]);
    } else if (topic === 'come') {
        const heard = await say(player, npc, [
            player => [Mood.quiz, 'Can I come?'],
            jarvald => [Mood.shock, 'An outerlander join us on an honoured hunt???'],
            jarvald => [
                Mood.neutral,
                'Well.... I guess... I might be able to allow you to join us, although it is a breach of many of our customs...',
            ],
            player => [Mood.happy, 'Oh, pleeeeease? I really LOVE killing stuff!'],
            jarvald => [
                Mood.neutral,
                'Well... I remain unconvinced that it would be wise to allow an outerlander to join us in such dangerous battle, but your enthusiasm seems genuine enough...',
            ],
            jarvald => [Mood.neutral, 'I will allow you to escort us, but you must pay me a sum of money first.'],
            player => [Mood.shock, "What? That's outrageous, why charge me money? And, uh, how much does it cost me?"],
            jarvald => [
                Mood.neutral,
                'Ah, the outerlanders have stolen from my people for many years, in this way you can help my community with a small amount of money...',
            ],
            jarvald => [Mood.neutral, 'Let us say... 1,000 coins. Payable in advance, of course.'],
            jarvald => [
                Mood.neutral,
                'For this I will take you to Waterbirth Island on my boat, and will bring you back here when you have had your fill of the hunt. Assuming you are still alive to wish to leave, of course.',
            ],
        ]);
        if (heard) {
            await offerPassage(action);
        }
    }
};

/** On the island: `greeting` on Talk-to, and either way whether they wish to go back, which costs nothing. */
const backToRellekka =
    (greeting: string[]): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        let going = false;
        await say(player, npc, [
            ...(isFremennik(player) && greeting.length ? greetsHunter(player) : greeting).map(line => jarvald => [Mood.neutral, line]),
            jarvald => [
                Mood.quiz,
                isFremennik(player)
                    ? ASKS_HUNTER
                    : 'Have you had your fill of the hunt and wish to return, or are you still feeling the joy of the cull?',
            ],
            options => [
                'I wish to return to Rellekka.',
                [
                    player => [Mood.neutral, 'I wish to return to Rellekka.'],
                    jarvald => [Mood.neutral, 'Then let us away; There will be death to bring here another day!'],
                    execute(() => (going = true)),
                ],
                'I want to stay here.',
                [
                    player => [Mood.neutral, 'I want to stay here.'],
                    jarvald => [Mood.laugh, 'Ha Ha Ha! A true huntsman at heart!'],
                    jarvald => [Mood.neutral, 'I myself have killed over a hundred of the dagger-mouths, and did not think it too many!'],
                ],
            ],
        ]);
        if (going) {
            await setSail(player, TO_RELLEKKA, null);
        }
    };

const onLogin: playerInitActionHandler = ({ player }) => {
    if (player.savedMetadata[HAS_SAILED]) {
        setVarbit(player, QUICK_TRAVEL, 1);
    }
};

/** Behind any quest that speaks through him. */
const giveWay = { mayPass: true, priority: -20 };

const plugin: ContentPlugin = {
    pluginId: 'rs:waterbirth_ship',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: JARVALD_AT_RELLEKKA,
            options: 'talk-to',
            walkTo: true,
            ...giveWay,
            handler: talkAtRellekka,
        },
        { type: 'npc_interaction', npcs: JARVALD_AT_RELLEKKA, options: 'travel', walkTo: true, handler: offerPassage },
        {
            type: 'npc_interaction',
            npcs: JARVALD_ON_THE_ISLAND,
            options: 'talk-to',
            walkTo: true,
            ...giveWay,
            handler: backToRellekka(['Ah, you live yet, outerlander!']),
        },
        { type: 'npc_interaction', npcs: JARVALD_ON_THE_ISLAND, options: 'travel', walkTo: true, handler: backToRellekka([]) },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
