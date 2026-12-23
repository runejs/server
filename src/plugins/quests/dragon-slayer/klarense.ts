import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { PLANKS_NEEDED, SHIP_PRICE, Stage, setStage, stageOf, stateOf } from './stages';

/**
 * Klarense, who owns the Lady Lumbridge at Port Sarim's docks (Lost City 377's klarense.rs2, whose menu is read off a video of January 2007), and Cabin Boy Jenkins
 * aboard her (cabin_boy_jenkins.rs2). Klarense sells her to a player on Oziach's errand for 2,000 coins; she needs her
 * hold patched before she will sail (lady-lumbridge.ts).
 */

// UNVERIFIED (CQ-49): Jenkins' talk, for which Lost City names no source; Klarense's once the hole is mended, once the ship has
// been to Crandor and after the quest, which are OSRS's ("no idea if this is supposed to exist"). A film would settle them.
type Label = 'start' | 'whenSeaworthy' | 'crandorWhenReady' | 'buy' | 'nevermind' | 'crandorForMe' | 'fixing' | 'noShip' | 'boardShip';

const NOT_SEAWORTHY = `You're interested in a trip on the Lady Lumbridge are you? I admit she looks fine, but she isn't seaworthy right now.`;

const parts = (player: Player) => ({
    start: (goTo: GoTo<Label>): DialogueTree => {
        const stage = stageOf(player);
        const owner: DialogueTree = [
            options => [
                `So would you like to sail this ship to Crandor Isle for me?`,
                [goTo('crandorForMe')],
                `So; what needs fixing on this ship?`,
                [goTo('fixing')],
                `What are you going to do now you don't have a ship?`,
                [goTo('noShip')],
                `Can I board the ship now?`,
                [goTo('boardShip')],
            ],
        ];
        if (stage === 'complete') {
            return [
                player => [Mood.quiz, `Hey, that's my ship!`],
                klarense => [
                    Mood.neutral,
                    `No, it's not. It may, to the untrained eye, at first appear to be the Lady Lumbridge, but it is definitely not. It's my new ship. It just happens to look slightly similar, is all.`,
                ],
                player => [Mood.angry, `It has Lady Lumbridge painted out and 'Klarense's Cruiser' painted over it!`],
                klarense => [Mood.neutral, `Nope, you're mistaken. It's my new boat.`],
                player => [Mood.quiz, `Well will you at least take me to Crandor in it?`],
                klarense => [Mood.neutral, `Nope. I don't take passengers on my ship.`],
                player => [Mood.angry, `Argh!`],
            ];
        }
        if (stage === Stage.sailedToCrandor) {
            return [
                klarense => [
                    Mood.shock,
                    `Wow! You sure are lucky! Seems the Lady Lumbridge just washed right up into the dock by herself!`,
                ],
                klarense => [Mood.neutral, `She's pretty badly damaged, though...`],
                ...owner,
            ];
        }
        if (stage >= Stage.boughtShip) {
            return owner;
        }
        if (stage === Stage.spokenToOziach) {
            return [
                klarense => [Mood.neutral, NOT_SEAWORTHY],
                options => [
                    `Do you know when she will be seaworthy?`,
                    [goTo('whenSeaworthy')],
                    `Would you take me to Crandor Isle when it's ready?`,
                    [goTo('crandorWhenReady')],
                    `I don't suppose I could buy it?`,
                    [goTo('buy')],
                    `Ah well, nevermind.`,
                    [goTo('nevermind')],
                ],
            ];
        }
        return [
            klarense => [Mood.neutral, NOT_SEAWORTHY],
            options => [`Do you know when she will be seaworthy?`, [goTo('whenSeaworthy')], `Ah well, nevermind.`, [goTo('nevermind')]],
        ];
    },
    crandorForMe: (): DialogueTree => [
        player => [Mood.quiz, `So would you like to sail this ship to Crandor Isle for me?`],
        klarense => [Mood.scared, `No not me, I'm frightened of dragons.`],
    ],
    fixing: (): DialogueTree => [
        player => [Mood.quiz, `So; what needs fixing on this ship?`],
        ...(stateOf(player).planks < PLANKS_NEEDED
            ? [
                  klarense => [
                      Mood.neutral,
                      `Well, the big gaping hole in the hold is the problem. You'll need a few wooden planks hammered in with steel nails to fix it.`,
                  ],
              ]
            : [
                  klarense => [Mood.neutral, `I dunno. It looks fine to me.`],
                  player => [Mood.quiz, `But you said it needed fix-`],
                  klarense => [Mood.neutral, `Yes, but that was before you fixed it!`],
              ]),
    ],
    boardShip: (): DialogueTree => [
        player => [Mood.quiz, `Can I board the ship now?`],
        klarense => [Mood.neutral, `Sure thing, she's all yours.`],
    ],
    noShip: (): DialogueTree => [
        player => [Mood.quiz, `What are you going to do now you don't have a ship?`],
        klarense => [Mood.neutral, `Oh, I'll be fine. Ive got work as Port Sarim's first lifeguard!`],
    ],
    whenSeaworthy: (): DialogueTree => [
        player => [Mood.quiz, `Do you know when she will be seaworthy?`],
        klarense => [Mood.neutral, `No, not really. Port Sarim's shipbuilders aren't very efficient. So it could be quite a while...`],
    ],
    crandorWhenReady: (): DialogueTree => [
        player => [Mood.quiz, `Would you take me to Crandor Isle when it's ready?`],
        klarense => [
            Mood.neutral,
            `Well, even if I knew how to get there, I wouldn't like to risk it. Especially after going to all the effort of fixing the old girl up.`,
        ],
    ],
    buy: (): DialogueTree => [
        player => [Mood.quiz, `I don't suppose I could buy it?`],
        klarense => [
            Mood.neutral,
            `I guess you could... I'm sure the work needed to do on it wouldn't be too expensive. How does 2000 gold sound for a price?`,
        ],
        klarense => [
            Mood.neutral,
            `I'll even throw in my Cabin boy Jenkins for free! He'll swab the decks and splice the mainsails for you!`,
        ],
        options => [
            `Yep, sounds good.`,
            [
                player => [Mood.quiz, `Yep, sounds good.`],
                ...(coinsHeld(player) < SHIP_PRICE
                    ? [player => [Mood.sad, `...except I don't have that kind of money on me...`]]
                    : [
                          execute(() => {
                              payCoins(player, SHIP_PRICE);
                              setStage(player, Stage.boughtShip);
                          }),
                          klarense => [Mood.quiz, `Okey dokey, she's all yours!`],
                      ]),
            ],
            `I'm not paying that much for a broken boat!`,
            [
                player => [Mood.angry, `I'm not paying that much for a broken boat!`],
                klarense => [Mood.neutral, `That's fair enough, I suppose.`],
            ],
        ],
    ],
    nevermind: (): DialogueTree => [player => [Mood.sad, `Ah well, nevermind.`]],
});

export const talkToKlarense: npcInteractionActionHandler = async ({ player, npc }) => {
    await converse([player, { npc, key: 'klarense' }], parts(player), 'start');
};

/** Where Jenkins puts a player ashore: 0_47_50_39_4, on the quay by the gangplank. */
const ASHORE = new Position(3047, 3204, 0);

export const talkToJenkins: npcInteractionActionHandler = async ({ player, npc }) => {
    await converse(
        [player, { npc, key: 'jenkins' }],
        {
            start: (goTo: GoTo<'ashore' | 'inspect' | 'crandor' | 'start'>): DialogueTree => [
                jenkins => [Mood.happy, `Ahoy! What d'ye think of yer ship then?`],
                options => [
                    `I'm ready to go back to shore.`,
                    [goTo('ashore')],
                    `I'd like to inspect her some more.`,
                    [goTo('inspect')],
                    `Can you sail this ship to Crandor?`,
                    [goTo('crandor')],
                ],
            ],
            ashore: (): DialogueTree => [
                player => [Mood.neutral, `I'm ready to go back to shore.`],
                execute(() => player.teleport(ASHORE)),
                text => `You disembark from the ship.`,
            ],
            inspect: (): DialogueTree => [
                player => [Mood.neutral, `I'd like to inspect her some more.`],
                jenkins => [Mood.neutral, `Aye.`],
            ],
            crandor: (): DialogueTree => [
                player => [Mood.quiz, `Can you sail this ship to Crandor?`],
                jenkins => [Mood.neutral, `Not me, sir! I'm just an 'umble cabin boy. You'll need a proper cap'n.`],
                player => [Mood.quiz, `Where can I find a captain?`],
                jenkins => [
                    Mood.confused,
                    `The cap'ns round 'ere seem to be a mite scared of Crandor. I ask 'em why and they just say it was afore my time,`,
                ],
                jenkins => [
                    Mood.shifty,
                    `but there is one cap'n I reckon might 'elp. I 'eard there's a retired 'un who lives in Draynor Village who's so desperate to sail again 'e'd take any job.`,
                ],
                jenkins => [Mood.neutral, `I can't remember 'is name, but 'e lives in Draynor Village an' makes rope.`],
            ],
        },
        'start',
    );
};
