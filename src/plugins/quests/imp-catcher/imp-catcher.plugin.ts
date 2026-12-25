import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Mood } from '@plugins/quests/mesanim';
import { logger } from '@runejs/common';

/**
 * Imp Catcher as reworked on 4 July 2006. Stages are 2004scape's `imp` varp (0, 1, then complete); the dialogue is the
 * OSRS wiki's transcript of the rework (Grayzag "enlisted an army" where 2004scape had him summon one), without its
 * later "Start the quest?" box and all-beads-already shortcut, and with 2004scape's moods. 2009scape has the journal.
 * The rework's ending: Mizgog working over his table with the beads (castOverTheBeads).
 */
export const QUEST_ID = 'rs:imp_catcher';
const STARTED = 1;
const BEADS = ['rs:black_bead', 'rs:white_bead', 'rs:yellow_bead', 'rs:red_bead'];
const AMULET = 'rs:amulet_of_accuracy';

// UNVERIFIED (MF-141): how long the beads stay on the table afterwards, for the player who brought them: 2009scape's
// ImpCatcher.finish. A video of 23 October 2007 (IPV_8q3bxwQ) still has them there some eight seconds on, and ends its view. One
// of 2006 that stays in the room would settle it.
const BEADS_ON_TABLE_TICKS = 80;

const beadsCarried = (player: Player): number => BEADS.filter(bead => player.inventory.has(gameId(bead))).length;

const quiet: DialogueTree = [
    player => [Mood.neutral, `Most of your friends are pretty quiet aren't they?`],
    mizgog => [Mood.neutral, `Yes, they've mostly got their heads in the clouds, thinking about magic.`],
];

const giveMeAQuest = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Give me a quest!`],
    mizgog => [Mood.happy, `Give me a quest what?`],
    options => [
        `Give me a quest please.`,
        [
            player => [Mood.neutral, `Give me a quest please.`],
            mizgog => [Mood.happy, `Well seeing as you asked nicely... I could do with some help.`],
            mizgog => [Mood.sad, `The wizard Grayzag next door decided he didn't like me so he enlisted an army of hundreds of imps.`],
            mizgog => [
                Mood.sad,
                `These imps stole all sorts of my things. Most of these things I don't really care about, just eggs and balls of string and things.`,
            ],
            mizgog => [Mood.sad, `But they stole my four magical beads. There was a red one, a yellow one, a black one, and a white one.`],
            mizgog => [Mood.sad, `These imps have now spread out all over the kingdom. Could you get my beads back for me?`],
            // The second answer is on IPV_8q3bxwQ (23 October 2007, 0:24).
            // UNVERIFIED (ST-13): "I'll try." as a choice is OSRS's transcript's; Lost City 377 has the player say it unasked. A film would settle it.
            options => [
                `I'll try.`,
                [
                    player => [Mood.happy, `I'll try.`],
                    execute(() => player.setQuestProgress(QUEST_ID, STARTED)),
                    mizgog => [Mood.happy, `That's great, thank you.`],
                ],
                `I've better things to do than chase imps.`,
                [
                    player => [Mood.neutral, `I've better things to do than chase imps.`],
                    mizgog => [
                        Mood.neutral,
                        `Well if you're not interested in the quests I have to give you, don't waste my time by asking me for them.`,
                    ],
                ],
            ],
        ],
        `Give me a quest or else!`,
        [
            player => [Mood.sad, `Give me a quest or else!`],
            mizgog => [Mood.happy, `Or else what? You'll attack me?`],
            mizgog => [Mood.laugh, `Hahaha!`],
        ],
        `Just stop messing around and give me a quest!`,
        [
            player => [Mood.angry, `Just stop messing around and give me a quest!`],
            mizgog => [Mood.happy, `Ah now you're assuming I have one to give.`],
        ],
    ],
];

/** Mizgog's magic table, without the beads (16169) and with them (16170), on his floor of the Wizards' Tower. */
const TABLE_BEFORE = 16169;
const TABLE_AFTER = 16170;
const TABLE_POSITION = new Position(3102, 3163, 2);
/** Where Mizgog stands to his table: his own spawn tile, beside it. */
const BESIDE_TABLE = new Position(3103, 3163, 2);
/** qip_imp_catcher_wizard: Mizgog leaning over his table. */
const WORKING_OVER_THE_TABLE = 4285;
/** "Mizgog's Beads", the ending's jingle (Jagex's mizgog_cutscene; the OSRS quest page). */
const BEADS_JINGLE = 'rs:jingle_133';
const PLACE_BEADS = 'rs:sound/mizgog_placebeads';
const BEADS_SPELL = 'rs:sound/mizgog_beads';
/** qip_imp_catcher_spotanim: blue stars circling twice. */
const STARS = 714;

/** The film's ticks, counted from the click on "You give four coloured beads to Wizard Mizgog.". */
const LEANS_OVER = 4;
const BEADS_APPEAR = 8;
/** The stars' own animation waits some four ticks, so they are seen from two and a half before the scroll. */
const STARS_RISE = 11;
/**
 * mizgog_beads, 3.1 seconds after mizgog_placebeads and 6 before the scroll, on two films with the game's sound: 4OANJYvAE6g (3 March
 * 2013), 2:31.05, 2:34.16 and 2:40.3, and vv17mWT6DNM, 0:33.33, 0:36.40 and 0:42.3. OSRS has it with the stars, three ticks after.
 */
const SPELL_HEARD = 9;
/** How high over the table: photographed at six heights, three stars in the film's places say so within some five. */
const STARS_HEIGHT = 110;
const LENGTH = 18;

/**
 * The ending added on 4 July 2006, as a video uploaded 23 October 2007 shows it (its ticks read from stills, good to
 * about one either way): a fixed, steep view of the table from the south; Mizgog leaning over it, all four beads on it
 * at once, and the player's own view back together with the scroll. That video is cut off above the beads; one of 1 August
 * 2007 (HOrafaNsas4, 1:34) shows the stars over the table for the last second and a half.
 */
const beadsScene = (at: { x: number; y: number; level: number }): Cutscene =>
    Cutscene.parse({
        id: 'imp_catcher_beads',
        stage: 'shared',
        // In the world, so it says where the player stands: where they are
        player: { at },
        fade: false,
        steps: [
            // The camera is a recording's (OSRS, revision 240), as the TSPS project wrote them down
            // (docs/f2p-varrock-parity.md, ImpCatcher.Quest.js at d9d9433). Under 800, from where the client draws the floors above too, and the tower's roof covers the room
            {
                at: 0,
                camera: { moveTo: { x: 3103, y: 3161, height: 775 }, lookAt: { x: 3103, y: 3162, height: 350 } },
            },
            { at: 0, jingle: BEADS_JINGLE },
            { at: LEANS_OVER, sound: { id: soundId(PLACE_BEADS) } },
            { at: SPELL_HEARD, sound: { id: soundId(BEADS_SPELL) } },
            { at: STARS_RISE, spotAnim: { id: STARS, at: { x: TABLE_POSITION.x, y: TABLE_POSITION.y, level: 2 }, height: STARS_HEIGHT } },
        ],
        length: LENGTH,
        end: 'stay',
    });

/** For how many players he is at his table right now: there is one of him, and two may bring their beads together. */
const watching = new WeakMap<Npc, number>();

/** Keeps him at his table until what this returns is called, for everybody he is there for. */
export const holdAtHisTable = (mizgog: Npc): (() => void) => {
    watching.set(mizgog, (watching.get(mizgog) ?? 0) + 1);
    mizgog.haltRandomMovement();
    if (!mizgog.position.equals(BESIDE_TABLE)) {
        mizgog.teleport(BESIDE_TABLE);
    }
    return () => {
        const others = (watching.get(mizgog) ?? 1) - 1;
        watching.set(mizgog, others);
        if (others === 0) {
            mizgog.resumeWandering();
        }
    };
};

/**
 * Plays the ending with the real Mizgog, who is alone in the video, held at his table for it. The beads are taken and
 * the quest is done once it is over, so a player who logs out during it still has them.
 */
const castOverTheBeads = async (player: Player, mizgog: Npc): Promise<void> => {
    const table = activeWorld.findObjectAtLocation(player, TABLE_BEFORE, TABLE_POSITION).object;
    if (!table || beadsCarried(player) !== BEADS.length) {
        return;
    }
    const letGo = holdAtHisTable(mizgog);
    try {
        const outcome = await playCutscene(
            player,
            beadsScene({ x: player.position.x, y: player.position.y, level: player.position.level }),
            {
                onTick: tick => {
                    if (tick === LEANS_OVER) {
                        mizgog.face(TABLE_POSITION);
                        mizgog.playAnimation(WORKING_OVER_THE_TABLE);
                    } else if (tick === BEADS_APPEAR) {
                        void player.personalInstance.replaceGameObject(TABLE_AFTER, table, BEADS_ON_TABLE_TICKS);
                    }
                },
            },
        );
        if (outcome !== 'finished' || beadsCarried(player) !== BEADS.length) {
            return;
        }
    } finally {
        letGo();
    }
    BEADS.forEach(bead => player.removeFirstItem(gameId(bead)));
    player.sendMessage('The Wizard hands you an amulet.');
    player.giveItem(AMULET);
    player.setQuestProgress(QUEST_ID, 'complete');
};

const findingBeads = (player: Player): { tree: DialogueTree; handsOver: () => boolean } => {
    let handedOver = false;
    const asked: DialogueTree = [mizgog => [Mood.happy, `So how are you doing finding my beads?`]];
    const carried = beadsCarried(player);
    if (carried === BEADS.length) {
        return {
            tree: [
                ...asked,
                player => [Mood.happy, `I've got all four beads. It was hard work I can tell you.`],
                mizgog => [
                    Mood.happy,
                    `Give them here and I'll check that they really are MY beads, before I give you your reward. You'll like it, it's an amulet of accuracy.`,
                ],
                // The beads go once the box has closed
                execute(() => {
                    handedOver = beadsCarried(player) === BEADS.length;
                }),
                text => `You give four coloured beads to Wizard Mizgog.`,
            ],
            handsOver: () => handedOver,
        };
    }
    return {
        tree:
            carried === 0
                ? [
                      ...asked,
                      player => [Mood.sad, `I've not found any yet.`],
                      mizgog => [
                          Mood.neutral,
                          `Well get on with it. I've lost a white bead, a red bead, a black bead, and a yellow bead. Go kill some imps!`,
                      ],
                  ]
                : [
                      ...asked,
                      player => [Mood.happy, `I have found some of your beads.`],
                      mizgog => [
                          Mood.neutral,
                          `Come back when you have them all. The colour of the four beads that I need are red, yellow, black, and white. Go chase some imps!`,
                      ],
                  ],
        handsOver: () => false,
    };
};

const talkToMizgog: npcInteractionActionHandler = async ({ player, npc }) => {
    const quest = player.getQuest(QUEST_ID);
    if (quest.complete) {
        // The transcript has nothing after the quest: 2004scape's
        await dialogue(
            [player, { npc, key: 'mizgog' }],
            [
                mizgog => [Mood.neutral, `Hello there.`],
                options => [
                    `Got any more quests?`,
                    [
                        player => [Mood.neutral, `Got any more quests?`],
                        mizgog => [Mood.neutral, `No, everything is good with the world today.`],
                    ],
                    `Most of your friends are pretty quiet aren't they?`,
                    quiet,
                ],
            ],
        );
        return;
    }
    if (quest.progress === STARTED) {
        const { tree, handsOver } = findingBeads(player);
        await dialogue([player, { npc, key: 'mizgog' }], tree);
        if (handsOver()) {
            await castOverTheBeads(player, npc);
        }
        return;
    }
    await dialogue(
        [player, { npc, key: 'mizgog' }],
        [
            mizgog => [Mood.neutral, `Hello there.`],
            options => [`Give me a quest!`, giveMeAQuest(player), `Most of your friends are pretty quiet aren't they?`, quiet],
        ],
    );
};

/**
 * Grayzag, by how far the player is with Mizgog's beads (in 435 he can no longer be attacked: his only option is Talk-to).
 *
 * UNVERIFIED (ST-7): the words are the OSRS transcript's alone, and the moods before and after the quest fitted to them; Lost City 377 has none for him. A
 * film of him talked to would settle it.
 */
export const talkToGrayzag: npcInteractionActionHandler = ({ player, npc }) => {
    const quest = player.getQuest(QUEST_ID);
    let tree: DialogueTree;
    if (quest.complete) {
        tree = [
            grayzag => [Mood.angry, `So you think finding those beads makes you clever, do you?`],
            player => [Mood.happy, `Well yes, actually.`],
            grayzag => [
                Mood.angry,
                `Well you'd better just watch your back, because when you least expect it I'll be there. You shouldn't go sticking your nose into other people's affairs, meddler.`,
            ],
        ];
    } else if (quest.progress === 0) {
        tree = [grayzag => [Mood.angry, `Not now, I'm trying to concentrate on a very difficult spell!`]];
    } else {
        tree = [
            grayzag => [
                Mood.laugh,
                `You're a fool, ${player.displayName}. Do you really think you'll find four imps out of thousands? Good luck. Ha!`,
            ],
        ];
    }
    dialogue([player, { npc, key: 'grayzag' }], tree);
};

/**
 * 2009scape's ImpCatcher journal ("gave me and Amulet" there read as "an"): each bead struck through once carried, with the
 * full stops of a video of 12 July 2007 (0n2B8Pp9dQ0, 2:43).
 */
const IMP_CATCHER_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Wizard Mizgog')} who is in the ${red("Wizard's Tower")}`,
        `There are no requirements for this quest.`,
    ),
    [STARTED]: (player: Player) => {
        if (beadsCarried(player) === BEADS.length) {
            return journal(
                done(`I have spoken to Wizard Mizgog.`),
                `I have collected all the missing beads and need to return them to ${red('Wizard Mizgog.')}`,
            );
        }
        const bead = (key: string, name: string) => (player.inventory.has(gameId(key)) ? done(`1 ${name}.`) : red(`1 ${name}.`));
        return journal(
            done(`I have spoken to Wizard Mizgog.`),
            `I need to collect some items by killing ${red('Imps.')}`,
            bead('rs:black_bead', 'Black Bead'),
            bead('rs:red_bead', 'Red Bead'),
            bead('rs:white_bead', 'White Bead'),
            bead('rs:yellow_bead', 'Yellow Bead'),
        );
    },
    complete: journal(
        done(`I have spoken to Wizard Mizgog.`),
        done(`I have collected all the beads.`),
        done(`Wizard Mizgog thanked me for finding his beads and gave me an Amulet of Accuracy.`),
        QUEST_COMPLETE,
    ),
};

export default {
    pluginId: 'rs:imp_catcher_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 34,
            name: 'Imp Catcher',
            points: 1,
            journalHandler: IMP_CATCHER_JOURNAL,
            onComplete: {
                questCompleteWidget: {
                    rewardText: ['875 Magic XP', 'Amulet of Accuracy'],
                    itemId: gameId(AMULET),
                    modelZoom: 200,
                    jingle: 'rs:quest_complete_1',
                },
                // 2004scape's imp_quest_complete: stat_advance(magic, 8750); the amulet came after the cutscene
                giveRewards: (player: Player): void => player.skills.magic.addExp(875),
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:wizard_mizgog', options: 'talk-to', walkTo: true, handler: talkToMizgog },
        { type: 'npc_interaction', npcs: 'rs:wizard_grayzag', options: 'talk-to', walkTo: true, handler: talkToGrayzag },
    ],
};
