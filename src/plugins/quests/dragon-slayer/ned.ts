import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { type NpcInteractionAction, PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { type NedChoice, continueWithNed } from '@plugins/quests/prince-ali-rescue/ned';
import { Stage as PrinceStage, stageBetween as princeStageBetween } from '@plugins/quests/prince-ali-rescue/stages';
import { takeItems } from '@plugins/travel/fare';
import { HoldLevel } from './lady-lumbridge';
import {
    CRANDOR_MAP,
    SHIP_NED,
    Stage,
    carried,
    carries,
    dragonquest,
    gettingMapParts,
    nearestNpc,
    setStage,
    stateOf,
    updateState,
} from './stages';

/**
 * Ned, the old sailor of Draynor Village (918), who will captain the Lady Lumbridge, and Ned aboard her (743), who
 * sails her onto Crandor's rocks: Lost City 377's ned.rs2 and dragonslayer_ned.rs2.
 *
 * Draynor's Ned is Prince Ali Rescue's (prince-ali-rescue/ned.ts). This hook answers ahead of it while Dragon Slayer
 * has something to say through him: hired, he talks of nothing but the voyage; back from Crandor, he asks after more
 * rope and offers to sail again; to a player looking for the map pieces he has not been asked yet, his greeting comes
 * with the Crandor question first. In those last two, picking one of Ned's own choices goes on with his own talk from
 * that choice (continueWithNed), without a second greeting.
 */

/** The voyage: Lost City 377's sail.constant route, drawn on the ship journey (interface 299) while varp 75 names it. */
const SHIP_JOURNEY = 299;
const JOURNEY_VARP = 75;
const ROUTE_PORT_SARIM_TO_CRANDOR = 3;
/** The journey's text line ("You Journey on the ship...."), which Lost City 377 writes the voyage on. */
const JOURNEY_TEXT = 25;
const JOURNEY_TEXT_DEFAULT = 'You Journey on the ship....';
const SAILING_JINGLE = 'rs:sailing_journey';
/** The map stands thirteen ticks: 7.9 and 7.8 seconds on videos of 21 July 2006 and 7 January 2007 (zmYEl97Smxs, bU8sQbojKH4). */
const VOYAGE_DELAY = 12;
/** ^crandor_tele_coord, 0_44_50_35_35: on the wreck. */
export const CRANDOR_LANDING = new Position(2851, 3235, 0);
/** How near the wreck's Ned has to be to speak after the crash. */
const NED_ON_THE_WRECK = 10;

// UNVERIFIED (CQ-49): what he says before he is hired and while there is no ship to sail, Classic's and OSRS's by Lost City, one
// line guessed; and once back from Crandor (the whale), OSRS's. That he sails again is in nomadgaming.com's guide of November 2005.
// His two questions once hired, and all he says aboard and on the wreck but the menu there, are on film.
type Label = 'beforeHired' | 'wheresYourShip' | 'hired' | 'backFromCrandor' | 'giveMap' | 'greeting';

/** Prince Ali Rescue's wool choice in Ned's menu: while the prince is being rescued, after Osman's word. */
const makesWool = (player: Player): boolean => princeStageBetween(player, PrinceStage.spokenOsman, PrinceStage.saved);

/** What this hook answers for: everything Dragon Slayer has Ned say. */
export const nedSpeaksForDragonSlayer = (player: Player): boolean => {
    const stage = dragonquest(player);
    const { nedHired } = stateOf(player);
    return stage === Stage.sailedToCrandor || (nedHired && stage < Stage.sailedToCrandor) || (gettingMapParts(stage) && !nedHired);
};

const parts = (player: Player, handOver: (choice: NedChoice) => void) => ({
    greeting: (goTo: GoTo<Label>): DialogueTree => [
        ned => [
            Mood.neutral,
            // UNVERIFIED (CQ-95): both games' words and a film's of 29 November 2007 (aCLYSayRErw, 3:18), so of August 2007 at the latest; Lost City 377
            // has "Why hello there, me friends call me Ned."
            `Why, hello there, ${player.appearance.gender === 0 ? 'lad' : 'lass'}. Me friends call me Ned. I was a man of the sea, but it's past me now. Could I be making or selling you some rope?`,
        ],
        options => [
            `You're a sailor? Could you take me to the island of Crandor?`,
            [goTo('beforeHired')],
            ...(makesWool(player) ? [`Ned, could you make other things from wool?`, [execute(() => handOver('otherThings'))]] : []),
            `Yes, I would like some rope.`,
            [execute(() => handOver('rope'))],
            `No thanks, Ned. I don't need any.`,
            [execute(() => handOver('decline'))],
        ],
    ],
    beforeHired: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `You're a sailor? Could you take me to the island of Crandor?`],
        ned => [Mood.sad, `Well, I was a sailor. I've not been able to get work at sea these days, though. They say I'm too old.`],
        text => `There is a wistfull look in Ned's eyes.`,
        ned => [Mood.sad, `I miss those days. If you could get me a ship I would take you anywhere.`],
        execute(() => updateState(player, { nedHired: true })),
        ...(dragonquest(player) < Stage.boughtShip
            ? [player => [Mood.neutral, `I will work on finding a sea worthy ship then.`]]
            : [goTo('wheresYourShip')]),
    ],
    wheresYourShip: (): DialogueTree => {
        const stage = dragonquest(player);
        if (stage === Stage.repairedShip) {
            return [
                player => [Mood.happy, `As it happens I do have a ship ready to sail!`],
                ned => [Mood.happy, `That'd be grand, where is it?`],
                player => [Mood.neutral, `It's called Lady Lumbridge and it's docked in Port Sarim.`],
                ned => [Mood.neutral, `I'll meet you there then.`],
                ned => [Mood.neutral, `Just show me the map and we can get ready to go!`],
            ];
        }
        if (stage === Stage.boughtShip) {
            return [
                player => [Mood.neutral, `It's called Lady Lumbridge and it's docked in Port Sarim.`],
                ned => [Mood.neutral, `That old pile of junk? Last I heard, she wasn't seaworthy.`],
                player => [Mood.neutral, `Yes, good point. I'd better go and fix her up.`],
            ];
        }
        if (stage === Stage.spokenToOziach) {
            return [
                player => [Mood.neutral, `Well, I don't actually have a ship yet.`],
                ned => [Mood.neutral, `Ah, well. Let me know when you do. The place to look would be Port Sarim.`],
            ];
        }
        return [];
    },
    hired: (goTo: GoTo<Label>): DialogueTree => {
        const stage = dragonquest(player);
        const takeMeNow: DialogueTree =
            stage < Stage.repairedShip
                ? [
                      ned => [Mood.neutral, `I said I would and old Ned is a man of his word!`],
                      ned => [Mood.quiz, `So where's your ship?`],
                      goTo('wheresYourShip'),
                  ]
                : stage === Stage.nedGivenMap || stage === Stage.sailedToCrandor
                  ? [
                        ned => [
                            Mood.neutral,
                            `I said I would and old Ned is a man of his word! I'll meet you on board the Lady Lumbridge in Port Sarim.`,
                        ],
                    ]
                  : [
                        ned => [Mood.neutral, `Ok, show me the map and we'll set sail now.`],
                        ...(carries(player, CRANDOR_MAP) && takesTheMap(player) ? [goTo('giveMap')] : []),
                    ];
        return [
            ned => [Mood.neutral, `Hello there lad.`],
            options => [
                `So are you going to take me to Crandor Island now then?`,
                [player => [Mood.quiz, `So are you going to take me to Crandor island now then?`], ...takeMeNow],
                `So are you still up to sailing this ship?`,
                [
                    player => [Mood.quiz, `So are you still up to sailing this ship?`],
                    ned => [Mood.neutral, `I said I would and old Ned is a man of his word!`],
                ],
            ],
        ];
    },
    backFromCrandor: (): DialogueTree => [
        ned => [Mood.neutral, `Hello there lad.`],
        player => [Mood.confused, `How did you get back from Crandor?`],
        ned => [Mood.neutral, `I got towed back by a passing friendly whale.`],
        ned => [Mood.quiz, `Anyway, would you like me to make some rope while you're here?`],
        options => [
            `Can you take me to Crandor again?`,
            [
                player => [Mood.quiz, `Can you take me to Crandor again?`],
                ned => [
                    Mood.neutral,
                    `Aye, that I could. I'll meet you at the Port Sarim docks again. I'll try to steer a little better this time!`,
                ],
                execute(() => updateState(player, { nedHired: true })),
            ],
            ...(makesWool(player) ? [`Ned, could you make other things from wool?`, [execute(() => handOver('otherThings'))]] : []),
            `Yes, I would like some rope.`,
            [execute(() => handOver('rope'))],
            `No thanks Ned, I don't need any.`,
            [execute(() => handOver('decline'))],
        ],
    ],
    giveMap: (): DialogueTree => giveMap(player),
});

/** Whether Ned takes the map: hired, and the ship repaired. */
export const takesTheMap = (player: Player): boolean => stateOf(player).nedHired && dragonquest(player) === Stage.repairedShip;

/** The map handed over, by talk or by use. */
const giveMap = (player: Player): DialogueTree => [
    text => `You give the map to Ned.`,
    execute(() => {
        takeItems(player, gameId(CRANDOR_MAP), carried(player, CRANDOR_MAP));
        setStage(player, Stage.nedGivenMap);
    }),
    player => [Mood.quiz, `Here you go.`],
    ned => [Mood.neutral, `I'll meet you at the ship then.`],
];

/** Draynor's Ned, while Dragon Slayer has something to say through him; Prince Ali Rescue's otherwise. */
export const talkToNedForDragonSlayer: npcInteractionActionHandler = async ({ player, npc }: NpcInteractionAction) => {
    if (!nedSpeaksForDragonSlayer(player)) {
        return PASS;
    }
    const stage = dragonquest(player);
    const start: Label = stage === Stage.sailedToCrandor ? 'backFromCrandor' : stateOf(player).nedHired ? 'hired' : 'greeting';
    let handedOver: NedChoice | undefined;
    const finished = await converse(
        [player, { npc, key: 'ned' }],
        parts(player, choice => {
            handedOver = choice;
        }),
        start,
    );
    if (finished && handedOver) {
        // One of Ned's own choices: his talk goes on from it, the greeting already said
        await continueWithNed(player, npc, handedOver);
    }
};

export const mapOnNed: itemOnNpcActionHandler = ({ player, npc }) => {
    if (!takesTheMap(player)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    dialogue([player, { npc, key: 'ned' }], giveMap(player));
};

/** The voyage, as on those videos, with no black screen, camera or fire (the rework's of 2007): the journey shown over the game while the player is put on the wreck, then the crash. */
const sailToCrandor = async (player: Player, ned: Npc): Promise<void> => {
    player.sendMessage('You feel the ship begin to move...');
    player.sendMessage('The ship is sailing across the ocean...');
    player.outgoingPackets.updateClientConfig(JOURNEY_VARP, ROUTE_PORT_SARIM_TO_CRANDOR);
    player.outgoingPackets.updateWidgetString(SHIP_JOURNEY, JOURNEY_TEXT, 'You sail to Crandor Isle.');
    player.interfaceState.openWidget(SHIP_JOURNEY, { slot: 'screen' });
    player.music.jingle(SAILING_JINGLE);
    player.teleport(CRANDOR_LANDING);
    setStage(player, Stage.sailedToCrandor);
    updateState(player, { nedHired: false, planks: 0 });
    try {
        await player.delayManager.scriptDelay(VOYAGE_DELAY);
    } catch {
        // Gone from the world at sea: they come back on the wreck, the voyage made
        return;
    }
    player.interfaceState.closeAllSlots();
    player.outgoingPackets.updateWidgetString(SHIP_JOURNEY, JOURNEY_TEXT, JOURNEY_TEXT_DEFAULT);
    const wreckNed = nearestNpc(player.position, activeWorld.findNpcsByKey(SHIP_NED, player.instance.instanceId), NED_ON_THE_WRECK) ?? ned;
    await dialogue(
        [player, { npc: wreckNed, key: 'ned' }],
        [
            text => `You hear a loud crack as the ship comes to a juddering halt.`,
            ned => [Mood.neutral, `Um.... I think we're there. I probably should have paid closer attention.`],
            player => [Mood.angry, `Gee... you think?`],
        ],
    );
};

/** Ned aboard the Lady Lumbridge, ready to sail; or on Crandor's wreck, stranded. */
export const talkToShipNed: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = dragonquest(player);
    const aboard = player.position.level === HoldLevel.readyToSail;
    if ((stage === Stage.nedGivenMap || stage === Stage.sailedToCrandor) && aboard) {
        let sailing = false;
        const finished = await dialogue(
            [player, { npc, key: 'ned' }],
            [
                ned => [Mood.quiz, `Ah! There you are! Ready to go?`],
                options => [
                    `Yep, lets go!`,
                    [player => [Mood.quiz, `Yep, lets go!`], execute(() => (sailing = true))],
                    `No, I'm not quite ready yet...`,
                    [
                        player => [Mood.neutral, `No, I'm not quite ready yet...`],
                        ned => [Mood.neutral, `Well, you go do whatever you need to do. I'll wait here for you until you're ready.`],
                    ],
                ],
            ],
        );
        if (finished && sailing) {
            await sailToCrandor(player, npc);
        }
        return;
    }
    await dialogue(
        [player, { npc, key: 'ned' }],
        [
            options => [
                `Is the ship ready to sail back?`,
                [
                    player => [Mood.quiz, `Is the ship ready to sail back?`],
                    ned => [Mood.neutral, `Well when we arrived, the ship took a nasty jar from those rocks.\nWe may be stranded.`],
                ],
                `So are you enjoying this exotic island vacation?`,
                [
                    player => [Mood.quiz, `So are you enjoying this exotic island vacation?`],
                    ned => [
                        Mood.neutral,
                        `Well it would have been better if I'd brought my sun lotion. Oh, and the skeletons which won't let me leave the ship probably aren't helping either.`,
                    ],
                ],
            ],
        ],
    );
};
