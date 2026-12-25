import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Witch's Potion, which was not reworked before 2007: 2004scape's hetty.rs2 and quest_hetty.rs2, line for line, with
 * their moods; the journal is 2009scape's. 2004scape's `hetty` varp is 1 started, 2 ingredients given; here those are
 * 50 and 75, the stages saves already hold. The rat's tail drops only while the quest is under way and only to a
 * player with none carried or banked (2004scape's rat.rs2; data/config/npcs/general.json). Burnt meat comes from
 * cooking.
 */
export const QUEST_ID = 'rs:witchs_potion';
const STARTED = 50;
const INGREDIENTS_GIVEN = 75;
const INGREDIENTS = ['rs:burnt_meat', 'rs:rats_tail', 'rs:eye_of_newt', 'rs:onion'];

const hasIngredients = (player: Player): boolean => INGREDIENTS.every(key => player.inventory.has(gameId(key)));

const darkerSelf = (player: Player): DialogueTree => [
    hetty => [Mood.happy, `Ok I'm going to make a potion to help bring out your darker self.`],
    hetty => [Mood.neutral, `You will need certain ingredients.`],
    player => [Mood.neutral, `What do I need?`],
    execute(() => player.setQuestProgress(QUEST_ID, STARTED)),
    hetty => [Mood.neutral, `You need an eye of newt, a rat's tail, an onion... Oh and a piece of burnt meat.`],
    player => [Mood.happy, `Great, I'll go and get them.`],
];

const searchOfAQuest = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I am in search of a quest.`],
    hetty => [Mood.neutral, `Hmmmm... Maybe I can think of something for you.`],
    hetty => [Mood.happy, `Would you like to become more proficient in the dark arts?`],
    options => [
        `Yes help me become one with my darker side.`,
        [player => [Mood.happy, `Yes help me become one with my darker side.`], ...darkerSelf(player)],
        `No I have my principles and honour.`,
        [player => [Mood.neutral, `No I have my principles and honour.`], hetty => [Mood.sad, `Suit yourself, but you're missing out.`]],
        `What, you mean improve my magic?`,
        [
            player => [Mood.sad, `What, you mean improve my magic?`],
            text => `The witch sighs.`,
            hetty => [Mood.neutral, `Yes, improve your magic...`],
            hetty => [Mood.sad, `Do you have no sense of drama?`],
            options => [
                `Yes I'd like to improve my magic.`,
                [player => [Mood.happy, `Yes I'd like to improve my magic.`], text => `The witch sighs.`, ...darkerSelf(player)],
                `No, I'm not interested.`,
                [
                    player => [Mood.neutral, `No, I'm not interested.`],
                    hetty => [Mood.neutral, `Many aren't to start off with.`],
                    text => `The witch smiles mysteriously.`,
                    hetty => [Mood.happy, `But I think you'll be drawn back to this place.`],
                ],
                `Show me the mysteries of the dark arts....`,
                [
                    player => [Mood.happy, `Show me the mysteries of the dark arts...`],
                    text => `The witch smiles mysteriously.`,
                    ...darkerSelf(player),
                ],
            ],
        ],
    ],
];

const ingredients = (player: Player): DialogueTree => {
    const asked: DialogueTree = [hetty => [Mood.happy, `So have you found the things for the potion?`]];
    if (!hasIngredients(player)) {
        return [
            ...asked,
            player => [Mood.sad, `No, not yet.`],
            hetty => [
                Mood.sad,
                `Well I can't make the potion without them! Remember... You need an eye of newt, a rat's tail, an onion, and a piece of burnt meat. Off you go dear!`,
            ],
        ];
    }
    return [
        ...asked,
        player => [Mood.happy, `Yes I have everything!`],
        hetty => [Mood.happy, `Excellent, can I have them then?`],
        text =>
            `You pass the ingredients to Hetty and she puts them all into her cauldron. Hetty closes her eyes and begins to chant. The cauldron bubbles mysteriously.`,
        player => [Mood.neutral, `Well, is it ready?`],
        execute(() => {
            if (hasIngredients(player)) {
                INGREDIENTS.forEach(key => player.removeFirstItem(gameId(key)));
                player.setQuestProgress(QUEST_ID, INGREDIENTS_GIVEN);
            }
        }),
        hetty => [Mood.happy, `Ok, now drink from the cauldron.`],
    ];
};

const talkToHetty: npcInteractionActionHandler = ({ player, npc }) => {
    const quest = player.getQuest(QUEST_ID);
    let tree: DialogueTree;
    if (quest.complete) {
        tree = [
            hetty => [Mood.happy, `How's your magic coming along?`],
            player => [Mood.happy, `I'm practicing and slowly getting better.`],
            hetty => [Mood.happy, `Good, good.`],
        ];
    } else if (quest.progress === INGREDIENTS_GIVEN) {
        tree = [hetty => [Mood.angry, `Well are you going to drink the potion or not?`]];
    } else if (quest.progress === STARTED) {
        tree = ingredients(player);
    } else {
        tree = [
            hetty => [Mood.neutral, `What could you want with an old woman like me?`],
            options => [
                `I am in search of a quest.`,
                searchOfAQuest(player),
                `I've heard that you are a witch.`,
                [
                    player => [Mood.happy, `I've heard that you are a witch.`],
                    hetty => [Mood.sad, `Yes it does seem to be getting fairly common knowledge.`],
                    hetty => [Mood.sad, `I fear I may get a visit from the witch hunters of Falador before long.`],
                ],
            ],
        ];
    }
    dialogue([player, { npc, key: 'hetty' }], tree);
};

const drinkFromCauldron: objectInteractionActionHandler = async ({ player }) => {
    if (player.getQuest(QUEST_ID).progress !== INGREDIENTS_GIVEN) {
        dialogue([player], [player => [Mood.neutral, `As nice as that looks I think I'll give it a miss for now.`]]);
        return;
    }
    await dialogue([player], [text => `You drink from the cauldron, it tastes horrible! You feel yourself imbued with power.`]);
    player.setQuestProgress(QUEST_ID, 'complete');
};

const asked = done(
    `I spoke to Hetty in her house at Rimmington. Hetty told me\nshe could increase my magic power if I can bring her\ncertain ingredients for a potion.`,
);
const brought = done(`I brought her an onion, a rat's tail, a piece of burnt meat\nand an eye of newt which she used to make a potion.`);

/**
 * 2009scape's WitchsPotion journal (its "told me." mid-sentence read as "told me"); the ingredients' page line for line as
 * videos of 9 July and 9 October 2007 show it (CAPfy7F-sPk, 2:48, and 8oy3aAc0JvQ, 0:32).
 */
const WITCHS_POTION_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Hetty')} who in her\nhouse in ${red('Rimmington')}, West of ${red('Port Sarim')}.`,
    ),
    [STARTED]: (player: Player) => {
        const item = (key: string, have: string, need: string) => (player.inventory.has(gameId(key)) ? done(have) : red(need));
        return journal(
            asked,
            '',
            `Hetty needs me to bring her the following:`,
            item('rs:onion', 'I have an onion with me', 'An onion'),
            item('rs:rats_tail', "I have a rat's tail with me", "A rat's tail"),
            item('rs:burnt_meat', 'I have a piece of burnt meat with me', 'A piece of burnt meat'),
            item('rs:eye_of_newt', 'I have an eye of newt with me', 'An eye of newt'),
        );
    },
    [INGREDIENTS_GIVEN]: journal(asked, brought, `I should drink from the ${red('cauldron')} and improve my magic!`),
    complete: journal(
        done(`I have spoken to Hetty.`),
        asked,
        brought,
        done(`I drank from the cauldron and my magic power increased!`),
        QUEST_COMPLETE,
    ),
};

export default {
    pluginId: 'rs:witchs_potion_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 42,
            name: `Witch's Potion`,
            points: 1,
            journalHandler: WITCHS_POTION_JOURNAL,
            onComplete: {
                questCompleteWidget: {
                    rewardText: ['325 Magic XP'],
                    itemId: gameId('rs:eye_of_newt'),
                    modelZoom: 400,
                    jingle: 'rs:quest_complete_3',
                },
                // 2004scape's hetty_quest_complete: stat_advance(magic, 3250)
                giveRewards: (player: Player): void => player.skills.magic.addExp(325),
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:hetty', options: 'talk-to', walkTo: true, handler: talkToHetty },
        { type: 'object_interaction', objectIds: 'rs:object/2024', options: 'drink from', walkTo: true, handler: drinkFromCauldron },
    ],
};
