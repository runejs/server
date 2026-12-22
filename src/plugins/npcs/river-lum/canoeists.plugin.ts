import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The four who teach canoeing by the River Lum's stations, since canoes came on 7 Mar 2006: Barfy Bill, Tarquin, Sigurd
 * and Hari. What each says of canoes goes by the player's Woodcutting, at the levels the canoes ask for. The words are the
 * OSRS wiki's transcripts (revs 15163236, 15163232, 15163233, 15163234); leaving an axe with them is of 2026.
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const LEVELS = { log: 12, dugout: 27, stableDugout: 42, waka: 57 };

type Canoe = keyof typeof LEVELS;

interface Canoeist {
    npc: string;
    greeting: string;
    /** Who they are, up to the offer to teach. */
    story: DialogueTree;
    /** What the player says to be taught. */
    ask: string;
    /** What anyone who can make a canoe hears. */
    how: DialogueTree;
    /** What comes after it, by the best canoe the player can make. */
    best: Record<Canoe, DialogueTree>;
}

const WALK_DOWN = `It's really quite simple. Just walk down to that tree on the bank and chop it down.`;
const SHAPE_IT = `When you have done that you can shape the log further with your axe to make a canoe.`;

const CANOEISTS: Canoeist[] = [
    {
        npc: 'rs:barfy_bill',
        greeting: `Oh! Hello there.`,
        story: [
            canoeist => [face, `My name is Ex Sea Captain Barfy Bill.`],
            player => [face, `Ex sea captain?`],
            canoeist => [face, `Yeah, I bought a lovely ship and was planning to make a fortune running her as a merchant vessel.`],
            player => [face, `Why are you not still sailing?`],
            canoeist => [face, `Chronic sea sickness. My first, and only, voyage was spent dry heaving over the rails.`],
            canoeist => [face, `If I had known about the sea sickness I could have saved myself a lot of money.`],
            player => [face, `What are you up to now then?`],
            canoeist => [face, `Well my ship had a little fire related problem. Fortunately it was well insured.`],
            canoeist => [face, `Anyway, I don't have to work anymore so I've taken to canoeing on the river.`],
            canoeist => [face, `I don't get river sick!`],
            canoeist => [face, `Would you like to know how to make a canoe?`],
        ],
        ask: `Could you teach me about canoes?`,
        how: [canoeist => [face, WALK_DOWN], canoeist => [face, SHAPE_IT]],
        best: {
            log: [
                canoeist => [face, `Hah! I can tell just by looking that you lack talent in woodcutting.`],
                player => [face, `What do you mean?`],
                canoeist => [face, `No Callouses! No Splinters! No camp fires littering the trail behind you.`],
                canoeist => [
                    face,
                    `Anyway, the only 'canoe' you can make is a log. You'll be able to travel 1 stop along the river with a log canoe.`,
                ],
            ],
            dugout: [
                canoeist => [
                    face,
                    `With your skill in woodcutting you could make my favourite canoe, the Dugout. They might not be the best canoe on the river, but they get you where you're going.`,
                ],
                player => [face, `How far will I be able to go in a Dugout canoe?`],
                canoeist => [face, `You will be able to travel 2 stops on the river.`],
            ],
            stableDugout: [
                canoeist => [face, `The best canoe you can make is a Stable Dugout, one step beyond a normal Dugout.`],
                canoeist => [face, `With a Stable Dugout you can travel to any place on the river.`],
                player => [face, `Even into the Wilderness?`],
                canoeist => [
                    face,
                    `Not likely! I've heard tell of a man up near Edgeville who claims he can use a Waka to get up into the Wilderness.`,
                ],
                canoeist => [face, `I can't think why anyone would wish to venture into that hellish landscape though.`],
            ],
            waka: [
                canoeist => [face, `Hoo! You look like you know which end of an axe is which!`],
                canoeist => [face, `You can easily build one of those Wakas. Be careful if you travel into the Wilderness though.`],
                canoeist => [face, `I've heard tell of great evil in that blasted wasteland.`],
                player => [face, `Thanks for the warning Bill.`],
            ],
        },
    },
    {
        npc: 'rs:tarquin',
        greeting: `Hello old bean. Is there something I can help you with?`,
        story: [
            canoeist => [face, `My name is Tarquin Marjoribanks.`],
            canoeist => [face, `I'd be surprised if you haven't already heard of me?`],
            player => [face, `Why would I have heard of you Mr. Marjoribanks?`],
            canoeist => [face, `It's pronounced 'Marchbanks'!`],
            canoeist => [face, `You should know of me because I am a member of the royal family of Misthalin!`],
            player => [face, `Are you related to King Roald?`],
            canoeist => [face, `Oh yes! Quite closely actually.`],
            canoeist => [face, `I'm his 4th cousin, once removed on his mothers side.`],
            player => [face, `Er... Okay. What are you doing here then?`],
            canoeist => [face, `I'm canoeing on the river! It's enormous fun! Would you like to know how?`],
        ],
        ask: `Could you teach me about canoes?`,
        how: [
            canoeist => [face, WALK_DOWN],
            canoeist => [face, SHAPE_IT],
            canoeist => [face, `My personal favourite is the Stable Dugout canoe. A finer craft you'll never see old bean!`],
            canoeist => [face, `A Stable Dugout canoe will take you pretty much the length of the Lum river.`],
            canoeist => [face, `Of course there are other canoes.`],
        ],
        best: {
            log: [
                canoeist => [face, `Further up river, near the Barbarian Village, I saw some darned fool 'canoeing' on a log!`],
                canoeist => [
                    face,
                    `Unfortunately, you don't have the skill to create anything more than one of those logs. I dare say it will only get 1 stop down the river!`,
                ],
                canoeist => [face, `Still, I'm sure it will satisfy one such as yourself.`],
                player => [face, `What's that supposed to mean?`],
                canoeist => [face, `Do not profane the royal house of Varrock by engaging me in further discourse you knave!`],
                player => [face, `Pfft! I doubt he even knows the King!`],
            ],
            dugout: [
                canoeist => [face, `You seem to be quite handy with an axe though!`],
                canoeist => [
                    face,
                    `I'm sure you can build a Dugout canoe. Not as fine as a Stable Dugout but it will carry you 2 stops on the river.`,
                ],
                canoeist => [face, `I should imagine it would suit your limited means.`],
                player => [face, `What do you mean when you say 'limited means'?`],
                canoeist => [face, `Well, you're just an itinerant adventurer!`],
                canoeist => [face, `What possible reason would you have for cluttering up my river with your inferior water craft!`],
            ],
            stableDugout: [
                canoeist => [
                    face,
                    `Ah! Perfect! You can make a Stable Dugout canoe! One of those will carry you to any civilised place on the river.`,
                ],
                canoeist => [
                    face,
                    `If you were of good pedigree I'd let you join my boat club. You seem to be one of those vagabond adventurers though.`,
                ],
                player => [face, `Charming!`],
                canoeist => [face, `Be off with you rogue!`],
            ],
            waka: [
                canoeist => [face, `Well ... erm. You seem to be able to make a Waka!`],
                player => [face, `Sounds fun, what's a Waka.`],
                canoeist => [
                    face,
                    `I've only ever seen one man on the river who uses a Waka. A big, fearsome looking fellow up near Edgeville.`,
                ],
                canoeist => [face, `People say he was born in the Wilderness and that he is looking for a route back.`],
                player => [face, `Is that true!`],
                canoeist => [face, `How should I know? I would not consort with such a base fellow!`],
            ],
        },
    },
    {
        npc: 'rs:sigurd',
        greeting: `Ha Ha! Hello!`,
        story: [
            canoeist => [face, `I'm Sigurd the Great and Brainy.`],
            player => [face, `Why do they call you the Great and Brainy?`],
            canoeist => [face, `Because I invented the Log Canoe!`],
            player => [face, `Log Canoe?`],
            canoeist => [
                face,
                `Yeash! Me and my cousins were having a great party by the river when we decided to have a game of 'Smack The Tree'`,
            ],
            player => [face, `Smack the Tree?`],
            canoeist => [face, `It's a game were you take it in turnsh shmacking a tree. First one to uproot the tree winsh!`],
            canoeist => [
                face,
                `Anyway, I won the game with a flying tackle. The tree came loose and down the river bank I went, still holding the tree.`,
            ],
            canoeist => [
                face,
                `I woke up a few hours later and found myself several miles down river. And thatsh how I invented the log canoe!`,
            ],
            player => [face, `So you invented the 'Log Canoe' by falling into a river hugging a tree?`],
            canoeist => [face, `Well I refined the design from the original you know!`],
            canoeist => [face, `I cut all the branches off to make it more comfortable. I could tell you how to if you like?`],
        ],
        ask: `Can you teach me about canoes?`,
        how: [canoeist => [face, WALK_DOWN], canoeist => [face, `Then take your axe to it and shape it how you like!`]],
        best: {
            log: [
                canoeist => [face, `You can make a log canoe like mine! It'll get you 1 stop down the river.`],
                canoeist => [
                    face,
                    `There's some snooty fella down near the Champions Guild who reckons his canoes are better than mine. He's never said it to my face though.`,
                ],
            ],
            dugout: [
                canoeist => [face, `You could make a Dugout canoe with your woodcutting skill, but I don't see why you would want to.`],
            ],
            stableDugout: [
                canoeist => [face, `Well, you're pretty handy with an axe!`],
                canoeist => [face, `You could make Stable Dugout canoes, like that snooty fella Tarquin.`],
                canoeist => [face, `He reckons his canoes are better than mine. He's never said it to my face though.`],
            ],
            waka: [
                canoeist => [face, `You look like you know your way around a tree, you can make a Waka canoe.`],
                player => [face, `What's a Waka?`],
                canoeist => [
                    face,
                    `I've only ever seen Hari using them. People say he's found a way to canoe the river underground and into the Wilderness`,
                ],
                canoeist => [face, `Hari hangs around up near Edgeville`],
                canoeist => [face, `He's a nice bloke.`],
            ],
        },
    },
    {
        npc: 'rs:hari',
        greeting: `Hello.`,
        story: [
            canoeist => [face, `My name is Hari.`],
            player => [face, `And what are you doing here Hari?`],
            canoeist => [face, `Like most people who come to Edgeville, I am here to seek adventure in the Wilderness.`],
            canoeist => [face, `I found a secret underground river that will take me quite a long way north.`],
            player => [face, `Underground river? Where does it come out?`],
            canoeist => [face, `It comes out in a pond located deep in the Wilderness.`],
            canoeist => [face, `I had to find a very special type of canoe to get me up the river though, would you like to know more?`],
        ],
        ask: `Could you teach me about canoes?`,
        how: [canoeist => [face, WALK_DOWN], canoeist => [face, SHAPE_IT]],
        best: {
            log: [
                canoeist => [face, `I can sense you're still a novice woodcutter, you will only be able to make a log canoe at present.`],
                player => [face, `Is that good?`],
                canoeist => [
                    face,
                    `A log will take you one stop along the river. But you won't be able to travel into the Wilderness on it.`,
                ],
            ],
            dugout: [
                canoeist => [
                    face,
                    `You are an average woodcutter. You should be able to make a Dugout canoe quite easily. It will take you 2 stops along the river.`,
                ],
                player => [face, `Can I take a dugout canoe to reach the Wilderness?`],
                canoeist => [face, `You would never make it there alive.`],
                player => [face, `Best not to try then.`],
            ],
            stableDugout: [
                canoeist => [face, `You seem to be an accomplished woodcutter. You will easily be able to make a Stable Dugout`],
                canoeist => [face, `They are reliable enough to get you anywhere on this river, except to the Wilderness of course.`],
                canoeist => [face, `Only a Waka can take you there.`],
                player => [face, `A Waka? What's that?`],
                canoeist => [face, `Come and ask me when you have improved your skills as a woodcutter.`],
            ],
            waka: [
                canoeist => [face, `Your skills rival mine friend. You will certainly be able to build a Waka.`],
                player => [face, `A Waka? What's that?`],
                canoeist => [
                    face,
                    `A Waka is an invention of my people, it's an incredible strong and fast canoe and will carry you safely to any destination on the river.`,
                ],
                player => [face, `Any destination?`],
                canoeist => [face, `Yes, you can take a waka north through the underground portion of this river.`],
                canoeist => [
                    face,
                    `It will bring you out at a pond in the heart of the Wilderness. Be careful up there, many have lost more than their lives in that dark and twisted place.`,
                ],
            ],
        },
    },
];

const lesson = (player: Player, teacher: Canoeist): DialogueTree => {
    const level = player.skills.getLevel('woodcutting');
    const best = (Object.keys(LEVELS) as Canoe[]).filter(canoe => level >= LEVELS[canoe]).pop();
    return [
        player => [face, teacher.ask],
        ...(best
            ? [...teacher.how, ...teacher.best[best]]
            : [
                  canoeist => [face, `Well, you don't look like you have the skill to make a canoe.`],
                  canoeist => [face, `You need to have at least level 12 woodcutting.`],
                  canoeist => [face, `Once you are able to make a canoe it makes travel along the river much quicker!`],
              ]),
    ];
};

const talkTo =
    (teacher: Canoeist): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        const teach = lesson(player, teacher);
        await dialogue(
            [player, { npc, key: 'canoeist' }],
            [
                player => [face, `Hello there.`],
                canoeist => [face, teacher.greeting],
                options => [
                    `Who are you?`,
                    [
                        player => [face, `Who are you?`],
                        ...teacher.story,
                        options => [`Yes`, teach, `No`, [player => [face, `No thanks, not right now.`]]],
                    ],
                    `Can you teach me about Canoeing?`,
                    teach,
                ],
            ],
        );
    };

export default {
    pluginId: 'rs:canoeists',
    hooks: CANOEISTS.map(canoeist => ({
        type: 'npc_interaction',
        npcs: canoeist.npc,
        options: 'talk-to',
        priority: -20,
        mayPass: true,
        walkTo: true,
        handler: talkTo(canoeist),
    })),
};
