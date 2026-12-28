import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { hasSailed } from './log-book';
import { Trip } from './trip';

/**
 * What Murphy says of his trips: on the pier as OSRS has it too (recording 3273, ticks 5543 to 5577), but for its two lines about the Kraken, which came later; and Lost City 377's
 * (murphy.rs2, murphy_at_sea.rs2). That he is asked for a sextant comes first (treasure-trails/tools.plugin.ts).
 *
 * UNVERIFIED (RT-2): his advice to who keeps sinking, and that the trawler is out already: both games' transcripts, so of August 2007 or before, and
 * not in Lost City 377. The faces are ours, and without the Kraken the advice ends as RuneScape's does. A film of either would settle it.
 * UNVERIFIED (MF-173): what he says at sea, which is Lost City's, its small letters after Old School. A film of somebody who talks to him there would settle it.
 */
/** On the pier he is the `npc` of an everyday talk (plain-talk.ts). */
const DEPARTS: DialogueTree = [
    leadTo(player =>
        Trip.underWay
            ? [
                  npc => [Mood.happy, 'Aye aye! Meet me on board the trawler.'],
                  npc => [
                      Mood.confused,
                      "Oh hang on. I'm already on a fishing trip with someone. You'll have to try back in a few minutes.",
                  ],
                  player => [Mood.confused, 'How can you be here and on board the boat?!'],
                  npc => [Mood.neutral, `That's Game Magic, ${player.appearance.gender === 1 ? 'lass' : 'son'}.`],
                  player => [Mood.shock, 'What?!'],
                  npc => [Mood.neutral, 'Never mind. Just try back later OK?'],
              ]
            : [npc => [Mood.happy, 'Aye aye! Meet me on board the trawler. I just need to get a few things together.']],
    ),
];
const WHAT_FISH = 'What fish do you catch?';
const NOT_SAFE = "Your boat doesn't look too safe.";
const COULD_I_HELP = 'Could I help?';

const whatFish: DialogueTree = [
    player => [Mood.quiz, WHAT_FISH],
    npc => [
        Mood.happy,
        "I get all sorts, anything that lies on the sea bed, you never know what you're going to get until you pull up the net!",
    ],
];
const notSafe: DialogueTree = [
    player => [Mood.confused, NOT_SAFE],
    npc => [Mood.bored, "That's because it's not, the darn thing's full of holes."],
    player => [Mood.quiz, "Oh, so I suppose you can't go out for a while?"],
    npc => [
        Mood.neutral,
        "Oh no, I don't let a few holes stop an experienced sailor like me. I could sail these seas in a barrel, I'll be going out soon enough.",
    ],
];
const couldIHelp: DialogueTree = [
    player => [Mood.neutral, COULD_I_HELP],
    npc => [
        Mood.happy,
        "Well of course you can! I'll warn you though, the seas are merciless and without fishing experience you won't catch much.",
    ],
    npc => [Mood.neutral, 'You need a fishing level of 15 or above to catch any fish on the trawler.'],
    npc => [Mood.neutral, "On occasions the net rips, so you'll need some rope to repair it."],
    npc => [Mood.neutral, "Repairing the net is difficult in the harsh conditions so you'll find it easier with a higher crafting level."],
    player => [Mood.quiz, 'Right...ok.'],
    npc => [Mood.bored, "There's also a slight problem with leaks."],
    player => [Mood.shock, 'Leaks?!'],
    npc => [Mood.happy, "Nothing some swamp paste won't fix..."],
    player => [Mood.quiz, 'Swamp paste?'],
    npc => [Mood.neutral, "Oh, and one more thing... I hope you're a good swimmer?"],
    options => [
        "Actually, I think I'll leave it.",
        [player => [Mood.shifty, "Actually, I think I'll leave it."], npc => [Mood.angry, "Bloomin' land lovers!!!"]],
        "I'll be fine, let's go.",
        [player => [Mood.happy, "I'll be fine, let's go."], ...DEPARTS],
        "What's swamp paste?",
        [
            player => [Mood.quiz, "What's swamp paste?"],
            npc => [Mood.neutral, 'Swamp tar mixed with flour which is then heated over a fire.'],
            player => [Mood.quiz, 'Where can I find swamp tar?'],
            npc => [Mood.sad, 'Unfortunately the only supply of swamp tar is in the swamps below Lumbridge.'],
        ],
    ],
];

const atFirst: DialogueTree = [
    player => [Mood.happy, 'Good day to you Sir.'],
    npc => [Mood.happy, 'Well hello my brave adventurer.'],
    player => [Mood.quiz, 'What are you up to?'],
    npc => [Mood.neutral, "Getting ready to go fishing of course. There's no time to waste!"],
    npc => [
        Mood.neutral,
        "I've got all the supplies I need from the shop at the end of the pier. They sell good rope, hammers and axes although their bailing buckets aren't too effective.",
    ],
    options => [
        WHAT_FISH,
        [...whatFish, options => [NOT_SAFE, [...notSafe, options => [COULD_I_HELP, couldIHelp]], COULD_I_HELP, couldIHelp]],
        NOT_SAFE,
        [...notSafe, options => [WHAT_FISH, [...whatFish, options => [COULD_I_HELP, couldIHelp]], COULD_I_HELP, couldIHelp]],
        COULD_I_HELP,
        couldIHelp,
    ],
];
const KEEP_SINKING = 'We keep sinking! Can you give me some advice?';
const advice: DialogueTree = [
    player => [Mood.sad, KEEP_SINKING],
    npc => [Mood.happy, "Aye aye matey! We'll soon get you ship shape!"],
    npc => [Mood.neutral, 'You need a fishing level of 15 or above to catch any fish on the trawler.'],
    npc => [Mood.neutral, "On occasions the net rips, so you'll need some rope to repair it."],
    npc => [Mood.neutral, "Repairing the net is difficult in the harsh conditions so you'll find it easier with a higher crafting level."],
    player => [Mood.neutral, 'Ah yes, got it.'],
    npc => [Mood.bored, "There's also a slight problem with leaks."],
    player => [Mood.bored, "Don't say!"],
    npc => [Mood.happy, "Nothing some swamp paste won't fix..."],
    player => [Mood.happy, 'Right so I need lots of swamp paste and plenty of rope. Thanks Murphy!'],
    npc => [Mood.happy, 'If all else fails use a bailing bucket!'],
];
const again: DialogueTree = [
    player => [Mood.happy, 'Hello again Murphy.'],
    npc => [Mood.happy, 'Good day to you land lover.\nFancy hitting the high seas again?'],
    options => [
        'No thanks, I still feel ill from last time.',
        [player => [Mood.neutral, 'No thanks, I still feel ill from last time.'], npc => [Mood.bored, 'Hah! ...Softy.']],
        KEEP_SINKING,
        advice,
        "Yes, let's do it!",
        [player => [Mood.happy, "Yes, let's do it!"], ...DEPARTS],
    ],
];
export const onThePier = (player: Player): DialogueTree => (hasSailed(player) ? again : atFirst);

const HOW_HE_DOES: DialogueTree[] = [
    [murphy => [Mood.happy, 'Get those fishies!']],
    [murphy => [Mood.sad, "I think i'm feeling a bit sea sick!"]],
    [murphy => [Mood.neutral, "It's a fierce sea today traveller, you best hold on tight."]],
];
/** Whoever insists goes down alone: the boat sails on with the others. */
export const atTheHelm: npcInteractionActionHandler = async ({ player, npc }) => {
    let insists = false;
    await dialogue(
        [player, { npc, key: 'murphy' }],
        [
            murphy => [Mood.neutral, 'Whoooahh sailor!'],
            options => [
                "I've had enough, take me back.",
                [
                    player => [Mood.bored, "I've had enough, take me back."],
                    murphy => [Mood.happy, 'Hah! .. the soft land lovers lost their sea legs have they?'],
                    player => [Mood.shifty, '...Something like that.'],
                    murphy => [Mood.neutral, "We're too far out now, It'd be dangerous"],
                    options => [
                        'I insist Murphy, take me back.',
                        [
                            player => [Mood.angry, 'I insist Murphy, take me back.'],
                            murphy => [Mood.bored, "Ok, ok, I'll try, but don't say I didn't warn you..."],
                            text => 'Murphy attempts to sharply turn the large ship.',
                            murphy => [Mood.sad, "Save yourself! We're going down!"],
                            execute(() => {
                                insists = true;
                            }),
                        ],
                        'Okay then Murphy, just keep us afloat.',
                        [
                            player => [Mood.neutral, 'Okay then Murphy, just keep us afloat.'],
                            murphy => [Mood.happy, "That's the attitude sailor...Aaaaar!"],
                        ],
                    ],
                ],
                'How you doing murphy?',
                [player => [Mood.quiz, 'How you doing Murphy?'], ...HOW_HE_DOES[randomBetween(0, HOW_HE_DOES.length - 1)]],
            ],
        ],
    );
    if (insists && Trip.underWay?.has(player)) {
        Trip.underWay.goesUnder(player);
    }
};
