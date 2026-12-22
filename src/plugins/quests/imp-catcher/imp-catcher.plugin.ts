import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { schedule } from '@engine/world/task';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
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

/** How long the beads stay on the table afterwards, for the player who brought them (2009scape's ImpCatcher.finish). */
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
            // The rework's "Start the Imp Catcher quest?" box is later OSRS; its two answers are ordinary options here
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
/** qip_imp_catcher_wizard: Mizgog over his table (2009scape plays it here). */
const WORKING_OVER_THE_TABLE = 4285;
/** qip_imp_catcher_spotanim, over the beads; it carries its own seq, 4286. */
const SPELL_OVER_THE_BEADS = 714;
/** "Mizgog's Beads", the ending's jingle (Jagex's mizgog_cutscene; the OSRS quest page). */
const BEADS_JINGLE = 'rs:jingle_133';
const PLACE_BEADS = 'rs:sound/mizgog_placebeads';
const BEADS_SPELL = 'rs:sound/mizgog_beads';
/** 2009scape: the player held 7 ticks; the quest done 3 ticks after the beads are taken. */
// UNVERIFIED (NS-79): 2009scape's ticks, unsourced. A video or a recording of the hand-in would settle it.
const HELD_TICKS = 7;
const UNTIL_DONE_TICKS = 3;

/**
 * The ending added on 4 July 2006 ("Wizard Mizgog places the four beads on the table and casts a spell on them", the
 * OSRS transcript; "Mizgog's Beads" plays through it, the OSRS quest page), as 2009scape plays it with the real Mizgog:
 * the beads taken, the player held 7 ticks, Mizgog turned to his table working over it (4285), and 3 ticks later the
 * quest complete with the beads on his table for 80 ticks. The cache's own sounds, jingle and spell over the beads go
 * where 2009scape's beats put the placing and the casting. No source gives a camera, a fade, the spell's height or
 * any other tick, so there are none.
 */
const castOverTheBeads = async (player: Player, mizgog: Npc): Promise<void> => {
    const table = activeWorld.findObjectAtLocation(player, TABLE_BEFORE, TABLE_POSITION).object;
    if (!table || beadsCarried(player) !== BEADS.length) {
        return;
    }
    BEADS.forEach(bead => player.removeFirstItem(gameId(bead)));
    const held = player.lock.hold('cutscene');
    let gone = false;
    held.onBroken(() => {
        gone = true;
    });
    try {
        // UNVERIFIED (CQ-5): the cache has this jingle, these sounds and the spell by Jagex's names, but nothing says when they
        // play: here on 2009scape's two moments. A video would settle it.
        mizgog.face(TABLE_POSITION);
        mizgog.playAnimation(WORKING_OVER_THE_TABLE);
        player.music.jingle(BEADS_JINGLE);
        player.playSound(PLACE_BEADS);
        await schedule(UNTIL_DONE_TICKS);
        if (gone) {
            return;
        }
        void player.personalInstance.replaceGameObject(TABLE_AFTER, table, BEADS_ON_TABLE_TICKS);
        player.outgoingPackets.sendStationaryGraphic(TABLE_POSITION, SPELL_OVER_THE_BEADS);
        player.playSound(BEADS_SPELL);
        player.sendMessage('The wizard hands you an amulet.');
        player.giveItem(AMULET);
        player.setQuestProgress(QUEST_ID, 'complete');
        await schedule(HELD_TICKS - UNTIL_DONE_TICKS);
    } finally {
        held.release();
    }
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

/** Grayzag, the rework's line (in 435 he can no longer be attacked: his only option is Talk-to). */
const talkToGrayzag: npcInteractionActionHandler = ({ player, npc }) => {
    dialogue(
        [player, { npc, key: 'grayzag' }],
        [
            grayzag => [
                Mood.laugh,
                `You're a fool, ${player.username}. Do you really think you'll find four imps out of thousands? Good luck. Ha!`,
            ],
        ],
    );
};

/** 2009scape's ImpCatcher journal ("gave me and Amulet" there read as "an"): each bead struck through once carried. */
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
        const bead = (key: string, name: string) => (player.inventory.has(gameId(key)) ? done(`1 ${name}`) : red(`1 ${name}`));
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
