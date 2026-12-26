import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID as RUNE_MYSTERIES } from '@plugins/quests/rune-mysteries/stages';
import { takeItems } from '@plugins/travel/fare';
import {
    COMPLETE,
    DREZEL_BELOW,
    ESSENCE,
    NOTED_ESSENCE,
    QUEST_ID,
    Stage,
    WOLFBANE,
    nothingInteresting,
    setStage,
    stageOf,
    stateOf,
} from './stages';

/**
 * Drezel by the monuments: Lost City 377's drezel.rs2. The fifty essences may come a few at a time, and each is a stage of the quest.
 */
type Drezel = Npc | string;

const talk = (player: Player, drezel: Drezel, tree: DialogueTree): Promise<boolean> =>
    dialogue([player, { npc: drezel, key: 'drezel' }], tree);

const howBadItIs = (player: Player): DialogueTree => [
    drezel => [
        Mood.neutral,
        `Ah, ${player.displayName}. I see you finally made it down here. Things are worse than I feared. I'm not sure if I will be able to repair the damage.`,
    ],
    player => [Mood.quiz, `Why, what's happened?`],
    drezel => [
        Mood.neutral,
        `From what I can tell, after you killed the guard dog who protected the entrance to the monuments, those Zamorakians forced the door into the main chamber`,
    ],
    drezel => [
        Mood.neutral,
        `and have used some kind of evil potion upon the well which leads to the source of the river Salve. As they have done this at the very mouth of the river`,
    ],
    drezel => [
        Mood.neutral,
        `it will spread along the entire river, disrupting the blessing placed upon it and allowing the evil creatures of Morytania to invade at their leisure.`,
    ],
    player => [Mood.shock, `What can we do to prevent that?`],
    drezel => [
        Mood.neutral,
        `Well, as you can see, I have placed a holy barrier on the entrance to this room from the South, but it is not very powerful and requires me to remain`,
    ],
    drezel => [
        Mood.neutral,
        `here focussing upon it to keep it intact. Should an attack come, they would be able to breach this defence very quickly indeed. What we need to do is`,
    ],
    drezel => [
        Mood.neutral,
        `find some kind of way of removing or counteracting the evil magic that has been put into the river source at the well, so that the river will flow pure once again.`,
    ],
    player => [Mood.quiz, `Couldn't you bless the river to purify it? Like you did with the water I took from the well?`],
    drezel => [
        Mood.sad,
        `No, that would not work, the power I have from Saradomin is not great enough to cleanse an entire river of this foul Zamorakian pollutant.`,
    ],
    ...(player.getQuest(RUNE_MYSTERIES).complete ? playersIdea(player) : drezelsIdea(player)),
];

/** To a player who has not done Rune Mysteries, as the one on _YOX1OcqCvI (18 April 2007). */
const drezelsIdea = (player: Player): DialogueTree => [
    drezel => [Mood.neutral, `I have only one idea how we could possibly cleanse the river.`],
    player => [Mood.quiz, `What's that?`],
    drezel => [
        Mood.neutral,
        `I have heard rumours recently that Mages have found some secret ore that absorbs magic into it and allows them to create runes.`,
    ],
    drezel => [
        Mood.neutral,
        `Should you be able to collect enough of this ore, it is possible it will soak up the evil potion that has been poured into the river, and purify it.`,
    ],
    player => [Mood.quiz, `Kind of like a filter? Okay, I guess it's worth a try. How many should I get?`],
    execute(() => setStage(player, Stage.bringEssence)),
    drezel => [
        Mood.neutral,
        `Well I have no knowledge of these ores other than speculation and gossip, but if the things I hear are true around fifty should be sufficient for the task.`,
    ],
];

/**
 * To one who has, who knows of the essence themselves: Nhgp_fe9Ld4 (9 March 2013, 12:19 to 12:35), the lines whole; Drezel's faces from
 * GBVtthRFDoQ (5 March, 9:41) and Tdac7gIa-kA (6 March, 8:56).
 *
 * UNVERIFIED (CQ-74): the player's own faces. The head is upright on all three, which quiz and confused are not; a helmet or a fringe
 * hides the rest. Another player's film would settle them.
 */
const playersIdea = (player: Player): DialogueTree => [
    player => [
        Mood.neutral,
        `Hmmm. I think I may have an idea. Would a type of rock that absorbs magic easily be of any use in getting this evil magic out of the river somehow?`,
    ],
    drezel => [
        Mood.happy,
        `Yes! That would be perfect! It could work as a kind of natural filter, removing the potion from the water at the very source and keeping the river pure!`,
    ],
    drezel => [Mood.quiz, `I have never heard of such a rock however. You must tell me of what you speak!`],
    player => [
        Mood.neutral,
        `Well, it is somewhat of a secret, but recently I helped the Mages at the Wizards' Tower discover a new kind of rock that absorbed magic and could be used to make Runes from.`,
    ],
    player => [Mood.neutral, `It's known as 'Rune Essence' and is very absorbant of magical energy.`],
    drezel => [
        Mood.neutral,
        `Saradomin truly smiled upon me when first we met adventurer! This sounds like the very answer we are looking for!`,
    ],
    player => [Mood.neutral, `I will be able to get you this essence very quickly. How many do you think we need?`],
    execute(() => setStage(player, Stage.bringEssence)),
    drezel => [
        Mood.neutral,
        `Well, should these essences be all that you say they are, it would take around fifty of them I would estimate to cleanse the river and keep it pure.`,
    ],
];

const wantsEssence = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage >= Stage.bringEssence && stage < COMPLETE;
};

const carriesAny = (player: Player, items: string[]): boolean => items.some(item => player.inventory.has(item));

const promises: DialogueTree = [
    player => [Mood.happy, `I brought you some Rune Essence.`],
    drezel => [
        Mood.confused,
        `You have brought me notes saying 'I promise to pay the bearer on demand the listed number of Rune Essence.' How is that supposed to help me?`,
    ],
];

const restored: DialogueTree = [
    drezel => [
        Mood.happy,
        `Excellent! That should do it! I will bless these stones and place them within the well, and Misthalin should be protected once more!`,
    ],
    drezel => [
        Mood.happy,
        `Please take this dagger; it has been handed down within my family for generations and is filled with the power of Saradomin. You will find that`,
    ],
    drezel => [
        Mood.happy,
        `it has the power to prevent werewolves from adopting their wolf form in combat as long as you have it equipped.`,
    ],
];

const giveEssence = async (player: Player, drezel: Drezel): Promise<void> => {
    let given = 0;
    for (const item of ESSENCE) {
        given += takeItems(player, gameId(item), COMPLETE - stageOf(player) - given);
    }
    player.sendMessage(`You give the priest your blank rune${given === 1 ? '' : 's'}.`);
    setStage(player, stageOf(player) + given);
    if (stageOf(player) === COMPLETE) {
        await finish(player, drezel);
    }
};

/** Lost City queues the end before he speaks: one who walks off from him has done the quest all the same. */
const finish = async (player: Player, drezel: Drezel): Promise<void> => {
    await talk(player, drezel, restored);
    player.setQuestProgress(QUEST_ID, 'complete');
};

const talkOfEssence = async (player: Player, drezel: Drezel): Promise<void> => {
    const first = stageOf(player) === Stage.bringEssence;
    if (carriesAny(player, ESSENCE)) {
        const handedOver = await talk(
            player,
            drezel,
            first
                ? [player => [Mood.happy, `I brought you some Rune Essence.`], drezel => [Mood.neutral, `Quickly, give it to me!`]]
                : [player => [Mood.happy, `I brought you some more essences.`], drezel => [Mood.neutral, `Quickly, give them to me!`]],
        );
        if (handedOver && carriesAny(player, ESSENCE)) {
            await giveEssence(player, drezel);
        }
        return;
    }
    if (carriesAny(player, NOTED_ESSENCE)) {
        await talk(player, drezel, promises);
        return;
    }
    await talk(
        player,
        drezel,
        first
            ? [
                  player => [Mood.quiz, `What am I supposed to do again?`],
                  drezel => [Mood.neutral, `Bring me fifty Rune Essence so that I can undo the damage done by those Zamorakians.`],
              ]
            : [
                  player => [Mood.quiz, `How many more essences do I need to bring you?`],
                  drezel => [Mood.neutral, `I need ${COMPLETE - stageOf(player)} more`],
              ],
    );
};

/** What he has to say of Morytania before he lets the player through: Lost City's, and on GBVtthRFDoQ (5 March 2013, 10:18). */
const warning = (player: Player): DialogueTree => [
    player => [Mood.quiz, `So can I pass through that barrier now?`],
    drezel => [
        Mood.neutral,
        `Ah, ${player.displayName}. For all the assistance you have given both myself and Misthalin in your actions, I cannot let you pass without warning you.`,
    ],
    drezel => [
        Mood.neutral,
        `Morytania is an evil land, filled with creatures and monsters more terrifying than any you have yet encountered. Although I will pray for you,`,
    ],
    drezel => [
        Mood.neutral,
        `you should take some basic precautions before heading over the Salve into it. The first place you will come across is the Werewolf trading post.`,
    ],
    drezel => [
        Mood.neutral,
        `In many ways Werewolves are like you and me, except never forget that they are evil vicious beasts at heart. The dagger I have given you is named 'Wolfbane'`,
    ],
    drezel => [
        Mood.neutral,
        `and it is a holy relic that prevents the werewolf people from changing form. I suggest if you battle with them that you keep it always equipped, for their`,
    ],
    drezel => [
        Mood.neutral,
        `wolf form is incredibly powerful, and would savage you very quickly. Please adventurer, promise me this: I should hate for you to die foolishly.`,
    ],
    player => [Mood.neutral, `Okay, I will keep it equipped whenever I fight werewolves.`],
    execute(() => {
        stateOf(player).warned = true;
    }),
];

const ownsWolfbane = (player: Player): boolean =>
    player.inventory.has(WOLFBANE) || player.bank.has(WOLFBANE) || player.isItemEquipped(WOLFBANE);

/** As recorded, words and faces: OSRS 365, t4930 to 4933, and t4810 to 4812 for a pack without room, his slip of the tongue included. */
const lostWolfbane = (player: Player): DialogueTree => [
    player => [Emote.NONE, `I've lost my wolfbane dagger.`],
    ...(player.inventory.hasSpace() ? givesItBack(player) : keepsIt),
];

const keepsIt: DialogueTree = [
    drezel => [Mood.neutral, `Yes I know, but you have no space for a it at the moment so I can't return it to you.`],
];

const givesItBack = (player: Player): DialogueTree => [
    execute(() => giveOrDrop(player, { itemId: gameId(WOLFBANE), amount: 1 })),
    drezel => [
        Mood.neutral,
        `Yes, I know! Luckily for you it washed up on the banks of the Salve earlier! Here, take it again, but please try and be more careful this time.`,
    ],
    drezel => [Mood.neutral, `It's a family heirloom after all!`],
    player => [Mood.neutral, `Thanks for that!`],
];

/** Lost City 377's greeting afterwards; its other choice, "Is there anything else interesting to do around here?", begins Nature Spirit. */
const afterwards: DialogueTree = [
    drezel => [Mood.neutral, `Greetings again adventurer. How go your travels in Morytania? Is it as evil as I have heard?`],
    player => [Mood.neutral, `Well, I'm going to look around a bit more.`],
    drezel => [Mood.neutral, `Well, that sounds like a good idea. Don't get into any trouble though!`],
];

export const talkToDrezelBelow: npcInteractionActionHandler = async ({ player, npc }) => {
    if (player.getQuest(QUEST_ID).complete) {
        const tree = !ownsWolfbane(player) ? lostWolfbane(player) : stateOf(player).warned ? afterwards : warning(player);
        await talk(player, npc, tree);
    } else if (stageOf(player) === COMPLETE) {
        // Logged out as he spoke, with every essence given
        await finish(player, npc);
    } else if (wantsEssence(player)) {
        await talkOfEssence(player, npc);
    } else if (stageOf(player) >= Stage.meetBelow) {
        await talk(player, npc, howBadItIs(player));
    }
    // Before that nobody has a way to him but one who came from the east: he says nothing, as Lost City has it (CQ-77)
};

export const essenceOnDrezel: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (wantsEssence(player)) {
        await giveEssence(player, npc);
    } else {
        nothingInteresting(player);
    }
};

export const notedEssenceOnDrezel: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (wantsEssence(player)) {
        await talk(player, npc, promises);
    } else {
        nothingInteresting(player);
    }
};

/** Drezel's word to a player at his barrier: GBVtthRFDoQ (5 March 2013, 10:18), and Lost City's for one who is not done. */
export const stopAtBarrier = async (player: Player): Promise<void> => {
    await talk(player, DREZEL_BELOW, [
        drezel => [Mood.angry, `STOP!`],
        player => [Mood.quiz, `Can't I go through there?`],
        player.getQuest(QUEST_ID).complete
            ? drezel => [
                  Mood.angry,
                  `Yes, now the Salve is restored you may, but speak to me first, as I have advice for you before you pass through.`,
              ]
            : drezel => [
                  Mood.neutral,
                  `No, you cannot! It is taking all of my willpower to hold that barrier in place. You must restore the sanctity of the Salve as soon as possible!`,
              ],
    ]);
};
