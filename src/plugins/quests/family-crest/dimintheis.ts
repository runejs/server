import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import {
    CREST,
    GAUNTLETS,
    QUEST_ID,
    STEEL_GAUNTLETS,
    Stage,
    carries,
    carriesOrBanks,
    isDone,
    setStage,
    stageOf,
    stateOf,
    update,
} from './stages';

/**
 * Dimintheis Fitzharmon, in the slums of Varrock: crest_dimintheis.rs2.
 *
 * Lost City has him take somebody who has spoken to Caleb and not yet brought him his fish (stage 2) for a stranger, and helping him again puts
 * them a stage back. Here he asks them for news, as he does from the next stage on.
 */
const opening: DialogueTree = [
    dimintheis => [Mood.neutral, `Hello. My name is Dimintheis, of the noble family Fitzharmon.`],
    options => [
        `Why would a nobleman live in a dump like this?`,
        [leadTo(dump)],
        `You're rich then? Can I have some money?`,
        [leadTo(rich)],
        `Hi, I am a bold adventurer.`,
        [leadTo(adventurer)],
    ],
];

const dump = (): DialogueTree => [
    player => [Mood.confused, `Why would a nobleman live in a dump like this?`],
    dimintheis => [Mood.sad, `The King has taken my estate from me until such time as I can show my family crest to him.`],
    options => [`Why would he do that?`, [leadTo(why)], `So where is this crest?`, [leadTo(where)]],
];

const why = (): DialogueTree => [player => [Mood.quiz, `Why would he do that?`], leadTo(lore)];

const lore = (): DialogueTree => [
    dimintheis => [
        Mood.neutral,
        `Well, there is a long standing rule of chivalry amongst the Varrockian aristocracy, where each noble family is in`,
    ],
    dimintheis => [
        Mood.neutral,
        `possession of a unique crest, which signifies the honour and lineage of the family. More than this however, it also represents the lawful rights of each family`,
    ],
    dimintheis => [
        Mood.neutral,
        `to prove their ownership of their wealth and lands. If the family crest is lost, then the family's estate is handed over to the current monarch until the crest is restored.`,
    ],
    dimintheis => [
        Mood.neutral,
        `This dates back to the times when there was much in- fighting amongst the noble families and their clans, and was introduced as a way of reducing the`,
    ],
    dimintheis => [
        Mood.neutral,
        `bloodshed that was devestating the ranks of the ruling classes at that time. When you captured a rival family's clan, you also captured their lands and wealth.`,
    ],
    leadTo(where),
];

const where = (): DialogueTree => [
    player => [Mood.neutral, `So where is this crest?`],
    dimintheis => [
        Mood.sad,
        `Well, my three sons took it with them many years ago when they rode out to fight in the war against the undead necromancer and his army in`,
    ],
    dimintheis => [
        Mood.sad,
        `the battle to save Varrock. For many years I had assumed them all dead, as I had heard no word from them, but recently I heard word that my son`,
    ],
    dimintheis => [
        Mood.neutral,
        `Caleb is alive and well, and trying to earn his fortune as a great chef in the lands beyond White Wolf Mountain, although I know not where.`,
    ],
    options => [`Ok, I will help you.`, [leadTo(accept)], `I'm not interested in that adventure right now.`, [leadTo(decline)]],
];

const accept = (player: Player): DialogueTree => [
    execute(() => {
        setStage(player, Stage.spokenToDimintheis);
        update(player, { piecesAreRight: true });
    }),
    player => [Mood.neutral, `Ok, I will help you.`],
    dimintheis => [
        Mood.happy,
        `I thank you greatly adventurer! Also... if you find Caleb... please... let him know his father still loves him....`,
    ],
];

const decline = (): DialogueTree => [
    player => [Mood.neutral, `I'm not interested in that adventure right now.`],
    dimintheis => [Mood.sad, `I realise it was a lot to ask of a stranger.`],
];

const rich = (): DialogueTree => [
    player => [Mood.happy, `You're rich then? Can I have some money?`],
    dimintheis => [
        Mood.angry,
        // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "Beggar" and "the money"
        `Gah! Lousy beggar! Your sort is what's ruining this great land! Why don't you just go and get a job if you need money so badly?`,
    ],
];

const adventurer = (): DialogueTree => [
    player => [Mood.happy, `Hi, I am a bold adventurer.`],
    dimintheis => [
        Mood.neutral,
        `An adventurer hmmm? How lucky. I may have an adventure for you. I desperately need my family crest returning to me. It is of utmost importance.`,
    ],
    options => [
        `Why are you so desperate for it?`,
        [leadTo(desperate)],
        `So where is this crest?`,
        [leadTo(where)],
        `I'm not interested in that adventure right now.`,
        [leadTo(decline)],
    ],
];

const desperate = (): DialogueTree => [player => [Mood.quiz, `Why are you so desperate for it?`], leadTo(lore)];

/** The crest is his with his first words, and the quest done with his last (AKFPNpw2ROQ, 2:35 to 2:48). */
const bringsTheCrest = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I have retrieved your crest.`],
    dimintheis => [
        Mood.happy,
        `Adventurer... I can only thank you for your kindness, although the words are insufficient to express the gratitude I feel!`,
    ],
    dimintheis => [
        Mood.happy,
        `You are truly a hero in every sense, and perhaps your efforts can begin to patch the wounds that have torn this family apart...`,
    ],
    dimintheis => [Mood.neutral, `I know not how I can adequately reward you for your efforts... although`],
    dimintheis => [
        Mood.neutral,
        `I do have these mystical gauntlets, a family heirloom that through some power unknown to me, have always returned to the head of the family`,
    ],
    dimintheis => [
        Mood.neutral,
        `whenever lost, or if the owner has died. I will pledge these to you, and if you should lose them return to me, and they will be here.`,
    ],
    dimintheis => [
        Mood.neutral,
        `They can also be granted extra powers. Take them to one of my sons, they should be able to imbue them with a skill for you.`,
    ],
    execute(() => {
        while (player.removeFirstItem(CREST) !== -1) {}
        player.sendMessage('You hand the crest over to Dimintheis.');
        player.setQuestProgress(QUEST_ID, 'complete');
    }),
];

const talkOf = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        return gratitude(player);
    }
    if (stage === Stage.notStarted) {
        return opening;
    }
    if (stage === Stage.spokenToDimintheis) {
        return [
            player => [Mood.quiz, `Where did you say I could find your son Caleb again?`],
            dimintheis => [
                Mood.neutral,
                `The only thing I have heard of my son Caleb is that he is trying to earn his fortune as a great chef in the lands beyond White Wolf Mountain.`,
            ],
        ];
    }
    if (carries(player, CREST)) {
        return bringsTheCrest(player);
    }
    // UNVERIFIED (CQ-105): at stage 2, see above; and as LC has it nowhere else
    return [dimintheis => [Mood.quiz, `Have you any news on my crest yet?`], player => [Mood.neutral, `I'm still looking for it.`]];
};

/** Done: he has back whatever gauntlets were lost, as the brothers last made them. */
const gratitude = (player: Player): DialogueTree => {
    const { gauntlets } = stateOf(player);
    const lost = gauntlets ? GAUNTLETS[gauntlets] : STEEL_GAUNTLETS;
    const hasThem = carriesOrBanks(player, lost) || player.isItemEquipped(lost);
    const thanks: DialogueTree = [
        dimintheis => [
            Mood.happy,
            `You have my eternal gratitude adventurer, for all you have done in saving my family's honour. Perhaps some day my sons will overcome their differences.`,
        ],
    ];
    if (hasThem) {
        return thanks;
    }
    const returned = `Your ${gauntlets ?? 'steel'} gauntlets returned to me through their magic power recently.`;
    if (!player.inventory.hasSpace()) {
        return [...thanks, dimintheis => [Mood.happy, `${returned} Clear some space and you can have them back.`]];
    }
    return [
        ...thanks,
        dimintheis => [Mood.happy, `${returned} Would you like them back?`],
        options => [
            `Yes please.`,
            [
                player => [Mood.happy, `Yes please.`],
                dimintheis => [Mood.neutral, `Here you go.`],
                execute(() => giveOrDrop(player, { itemId: gameId(lost), amount: 1 })),
            ],
            `Not right now.`,
            [
                player => [Mood.neutral, `Not right now.`],
                dimintheis => [Mood.neutral, `Well, come back if you change your mind any time. I owe you for your trouble.`],
            ],
        ],
    ];
};

export const talkToDimintheis: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'dimintheis' }], talkOf(player));
};
