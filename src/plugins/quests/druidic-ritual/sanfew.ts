import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import {
    ASKS_FOR_CLOTHES,
    TELLS_AGAIN,
    THANKS_FOR_GOUTWEED,
    WHAT_WAS_IT,
    exchangeOption,
    exchanges,
    hasBroughtGoutweed,
    hasGoutweedForHim,
    isAfterGoutweed,
    takesGoutweed,
    wantsClothes,
    workFor,
} from '@plugins/quests/eadgars-ruse/sanfew';
import { Mood } from '@plugins/quests/mesanim';
import { ENCHANTED_MEATS, QUEST_ID, Stage, hasAllEnchantedMeats, stageOf } from './stages';

/**
 * Sanfew, upstairs in his house in Taverley: Lost City 377's sanfew.rs2, whose words are those of the films wherever they show him
 * (kaqemeex.ts names them): the meats asked for, not brought yet, and handed over. What he says of goutweed is Eadgar's Ruse's.
 */
// What he says before the quest and after it, and to a player who does not need him, is Lost City 377's, recorded or in the later games' transcripts too;
// his faces there are Lost City's.

type Label = 'greeting' | 'information' | 'questions' | 'ingredients' | 'teachHerblore' | 'dontNeed' | 'moreWork' | 'exchange';

const DONT_NEED = "Actually, I don't need to speak to you.";
const MORE_WORK = `Have you any more work for me, to help reclaim the circle?`;

/**
 * Takes the four enchanted meats for the potion, one of each, and moves the quest on: only all four together, and
 * only while Sanfew is waiting for them. Whether he took them.
 */
export const handOverMeats = (player: Player): boolean => {
    if (stageOf(player) !== Stage.spokenToSanfew || !hasAllEnchantedMeats(key => player.inventory.has(key))) {
        return false;
    }
    for (const meat of ENCHANTED_MEATS) {
        player.removeFirstItem(meat);
    }
    player.setQuestProgress(QUEST_ID, Stage.givenIngredients);
    return true;
};

/** What the player may say to Sanfew's greeting, by the stage. */
const greetingOptions = (player: Player, goTo: GoTo<Label>): DialogueTree => {
    const stage = stageOf(player);
    if (hasGoutweedForHim(player)) {
        return THANKS_FOR_GOUTWEED;
    }
    if (wantsClothes(player)) {
        return ASKS_FOR_CLOTHES;
    }
    if (isAfterGoutweed(player)) {
        return [options => [WHAT_WAS_IT, TELLS_AGAIN, DONT_NEED, [goTo('dontNeed')]]];
    }
    if (hasBroughtGoutweed(player)) {
        return [options => [exchangeOption(player), [goTo('exchange')], MORE_WORK, [goTo('moreWork')], DONT_NEED, [goTo('dontNeed')]]];
    }
    if (stage === Stage.started) {
        return [
            options => [`I've been sent to help purify the Varrock stone circle.`, [goTo('information')], DONT_NEED, [goTo('dontNeed')]],
        ];
    }
    if (stage === Stage.notStarted) {
        return [
            options => [
                `I've heard you druids might be able to teach me herblore.`,
                [goTo('teachHerblore')],
                DONT_NEED,
                [goTo('dontNeed')],
            ],
        ];
    }
    return [options => [MORE_WORK, [goTo('moreWork')], DONT_NEED, [goTo('dontNeed')]]];
};

/** Past the meats: Lost City 377's `%druidquest > ^druid_spoken_sanfew`, its completion counted. */
const pastTheMeats = (stage: number | 'complete'): boolean => stage === 'complete' || stage > Stage.spokenToSanfew;

const parts = (player: Player): Parts<Label> => ({
    greeting: (goTo: GoTo<Label>): DialogueTree => [
        sanfew => [Mood.quiz, `What can I do for you young 'un?`],
        ...greetingOptions(player, goTo),
    ],
    information: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `I've been sent to assist you with the ritual to purify the Varrockian stone circle.`],
        sanfew => [
            Mood.neutral,
            `Well, what I'm struggling with right now is the meats needed for the potion to honour Guthix. I need the raw meat of four different animals for it, but not just any old meats will do.`,
        ],
        sanfew => [Mood.neutral, `Each meat has to be dipped individually into the Cauldron of Thunder for it to work correctly.`],
        execute(() => {
            if (stageOf(player) === Stage.started) {
                player.setQuestProgress(QUEST_ID, Stage.spokenToSanfew);
            }
        }),
        goTo('questions'),
    ],
    questions: (): DialogueTree => [
        options => [
            `Where can I find this cauldron?`,
            [
                player => [Mood.quiz, `Where can I find this cauldron?`],
                sanfew => [
                    Mood.neutral,
                    `It is located somewhere in the mysterious underground halls which are located somewhere in the woods just South of here. They are too dangerous for me to go myself however.`,
                ],
            ],
            `Ok, I'll do that then.`,
            [player => [Mood.neutral, `Ok, I'll do that then.`], sanfew => [Mood.happy, `Well thank you very much!`]],
        ],
    ],
    ingredients: (goTo: GoTo<Label>): DialogueTree => {
        const asked: DialogueTree = [sanfew => [Mood.quiz, `Did you bring me the required ingredients for the potion?`]];
        if (hasAllEnchantedMeats(key => player.inventory.has(key))) {
            return [
                ...asked,
                player => [Mood.happy, `Yes, I have all four now!`],
                sanfew => [Mood.happy, `Well hand 'em over then ${player.appearance.gender === 0 ? 'lad' : 'lass'}!`],
                sanfew => [
                    Mood.happy,
                    `Thank you so much adventurer! These meats will allow our potion to honour Guthix to be completed, and bring one step closer to reclaiming our stone circle!`,
                ],
                execute(() => handOverMeats(player)),
                sanfew => [
                    Mood.neutral,
                    `Now go and talk to Kaqemeex and he will introduce you to the wonderful world of herblore and potion making!`,
                ],
            ];
        }
        return [
            ...asked,
            player => [Mood.sad, `No, not yet...`],
            sanfew => [Mood.neutral, `Well let me know when you do young 'un.`],
            options => [
                `What was I meant to be doing again?`,
                [
                    player => [Mood.neutral, `What was I meant to be doing again?`],
                    sanfew => [
                        Mood.neutral,
                        `Trouble with your memory eh young 'un? I need the raw meats of four different animals that have been dipped into the Cauldron of Thunder so I can make my potion to honour Guthix.`,
                    ],
                    player => [Mood.neutral, `Ooooh yeah, I remember.`],
                    goTo('questions'),
                ],
                `I'll get on with it.`,
                [player => [Mood.neutral, `I'll get on with it.`], sanfew => [Mood.happy, `Good, good.`]],
            ],
        ];
    },
    teachHerblore: (): DialogueTree => [
        player => [Mood.quiz, `So... I've heard you druids might be able to teach me herblore...`],
        sanfew => [
            Mood.neutral,
            // "at out stone circle" is Lost City's
            `Herblore eh? You're probably best off talking to Kaqemeex about that; he's the best herblore teacher we currently have. I believe at the moment he's at out stone circle just North of here.`,
        ],
        player => [Mood.happy, `Thanks.`],
    ],
    dontNeed: (): DialogueTree => [
        player => [Mood.confused, DONT_NEED],
        sanfew => [Mood.neutral, `Well, we all make mistakes sometimes.`],
        // Lost City 377's two labels: past the meats with a full stop, before them without
        execute(() => player.sendMessage(pastTheMeats(stageOf(player)) ? 'Sanfew grunts.' : 'Sanfew grunts')),
    ],
    moreWork: (): DialogueTree => [
        player => [Mood.quiz, `Have you any more work for me to help reclaim the stone circle?`],
        ...(workFor(player, stageOf(player) === 'complete') ?? [
            sanfew => [
                Mood.neutral,
                `Well, not right now I don't think young 'un. In fact, I need to make some more preparations myself for the ritual. Rest assured, if I need any more help I will ask you again.`,
            ],
        ]),
    ],
    exchange: () => exchanges(player),
});

export const talkToSanfew: npcInteractionActionHandler = async ({ player, npc }) => {
    const thanked = hasGoutweedForHim(player);
    await converse([player, { npc, key: 'sanfew' }], parts(player), stageOf(player) === Stage.spokenToSanfew ? 'ingredients' : 'greeting');
    if (thanked) {
        takesGoutweed(player);
    }
};
