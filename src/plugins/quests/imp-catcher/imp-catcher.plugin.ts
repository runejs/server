import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { objectId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Imp Catcher as reworked on 4 July 2006. Stages are 2004scape's `imp` varp (0, 1, then complete); the dialogue is the
 * OSRS wiki's transcript of the rework (Grayzag "enlisted an army" where 2004scape had him summon one), without its
 * later "Start the quest?" box and all-beads-already shortcut, and with 2004scape's moods. 2009scape has the journal.
 *
 * The rework's ending: Mizgog lays the four beads on his magic table and casts a spell on them (the transcript's stage
 * direction, jingle 133 "Mizgog's Beads"). The 435 cache has its pieces under Jagex's names: the table before and after
 * (locs 16169 and 16170; 16169 stands beside him), the wizard's spell (seq 4286, qip_imp_catcher_spell) and its
 * graphic (spot anim 714, qip_imp_catcher_spotanim). How long each takes is not recorded; the beats here are a tick
 * or two apart.
 */
export const QUEST_ID = 'rs:imp_catcher';
const STARTED = 1;
const BEADS = ['rs:black_bead', 'rs:white_bead', 'rs:yellow_bead', 'rs:red_bead'];
const AMULET = 'rs:amulet_of_accuracy';

const MAGIC_TABLE_AT = new Position(3102, 3163, 2);
const TABLE_WITH_BEADS = 'rs:object/16170';
const SPELL_ANIMATION = 4286;
const SPELL_GRAPHIC = 714;
const BEADS_JINGLE = 'rs:jingle_133';
/** How long the beads stay on the table for the player who brought them. */
const BEADS_ON_TABLE_TICKS = 10;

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

/** The beads on the table and the spell over them, then the amulet; completion follows. */
const castOverTheBeads = async (player: Player, mizgog: Npc): Promise<void> => {
    mizgog.face(MAGIC_TABLE_AT);
    const table = activeWorld.findObjectAtLocation(player, objectId('rs:object/16169')!, MAGIC_TABLE_AT).object;
    if (table) {
        void player.personalInstance.replaceGameObject(objectId(TABLE_WITH_BEADS)!, table, BEADS_ON_TABLE_TICKS);
    }
    player.music.jingle(BEADS_JINGLE);
    await activeWorld.ticks(1);
    mizgog.playAnimation(SPELL_ANIMATION);
    mizgog.playGraphics({ id: SPELL_GRAPHIC, height: 0, delay: 0 });
    await activeWorld.ticks(3);
    mizgog.face(player);
    player.giveItem(AMULET);
    player.sendMessage('The wizard hands you an amulet.');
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
                execute(() => {
                    if (beadsCarried(player) === BEADS.length) {
                        BEADS.forEach(bead => player.removeFirstItem(gameId(bead)));
                        handedOver = true;
                    }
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
            player.setQuestProgress(QUEST_ID, 'complete');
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
                `You're a fool, ${player.displayName}. Do you really think you'll find four imps out of thousands? Good luck. Ha!`,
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
                    rewardText: ['875 Magic XP', 'Amulet of accuracy'],
                    itemId: gameId(AMULET),
                    modelZoom: 200,
                },
                // 2004scape's imp_quest_complete: stat_advance(magic, 8750); the amulet came in the set piece
                giveRewards: (player: Player): void => player.skills.magic.addExp(875),
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:wizard_mizgog', options: 'talk-to', walkTo: true, handler: talkToMizgog },
        { type: 'npc_interaction', npcs: 'rs:wizard_grayzag', options: 'talk-to', walkTo: true, handler: talkToGrayzag },
    ],
};
