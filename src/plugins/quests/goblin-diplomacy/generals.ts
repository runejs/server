import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { TRY_ONS } from './cutscenes';
import { GENERALS, GOLD_BAR, QUEST_ID, Stage, type Wanted, grubfootFor, stageOf, wantedAt } from './stages';

/**
 * Generals Bentnoze and Wartface. Their talk is the OSRS wiki's transcript, each general with his own lines whoever is
 * clicked: Wartface wants green, Bentnoze red. Its "Start the Goblin Diplomacy quest?" box is later OSRS; its two
 * answers are ordinary options here, worded as the player says them. Where a film of 2006 has other words, they are the
 * film's. While the quest is under way the third question is 2009scape's (where to get the armour, or handing it over), as
 * the transcript only says "above". Moods: goblin chat, and 2004scape's for the player where it has the line.
 */

type General = 'bentnoze' | 'wartface';

/** Which general an NPC is, and the pair it belongs to (the chatheads of the other come from the same pair). */
const generalOf = (npc: Npc): { general: General; pair: (typeof GENERALS)[keyof typeof GENERALS] } => {
    const pair = Object.values(GENERALS).find(each => each.bentnoze === npc.key || each.wartface === npc.key) ?? GENERALS.rework;
    return { general: pair.wartface === npc.key ? 'wartface' : 'bentnoze', pair };
};

/** The generals as dialogue speakers, both of the pair the player sees. */
const speakers = (player: Player, npc: Npc) => {
    const { general, pair } = generalOf(npc);
    const speaker = (which: General) => ({ npc: which === general ? npc : pair[which], key: which });
    return [player, speaker('bentnoze'), speaker('wartface')];
};

/** The menu each talk comes back to: the first questions, or those after hearing of the goblin new century. */
type Menu = 'topics' | 'moreTopics';
type Label =
    | Menu
    | 'opener'
    | 'looksFat'
    | 'notFat'
    | 'why'
    | 'newCentury'
    | 'peace'
    | 'morePeace'
    | 'pick'
    | 'colours'
    | 'red'
    | 'green'
    | 'different'
    | 'howToGetIt'
    | 'where'
    | 'whereArmour'
    | 'whereDye'
    | 'leave';

/** One of their five quarrels, picked at random each time. */
const quarrels = (goTo: GoTo<Label>): DialogueTree[] => [
    [
        bentnoze => [Mood.goblin, `All goblins should wear red armour!`],
        wartface => [Mood.goblin, `Not red! Red armour make you look fat.`],
        bentnoze => [Mood.goblin, `Everything make YOU look fat!`],
        wartface => [Mood.goblin, `Shut up!`],
        bentnoze => [Mood.goblin, `Fatty!`],
        wartface => [Mood.goblin, `SHUT UP!`],
        bentnoze => [Mood.goblin, `Even this human think you look fat! Don't you, human?`],
        player => [Mood.neutral, `Um...`],
        options => [
            `Yes, he looks fat.`,
            [goTo('looksFat')],
            `No, he doesn't look fat.`,
            [goTo('notFat')],
            `I'll leave you to it.`,
            [goTo('leave')],
        ],
    ],
    [
        wartface => [Mood.goblin, `I tell all goblins in village to wear green armour now!`],
        bentnoze => [Mood.goblin, `They not listen to you! I already tell them wear red armour!`],
        wartface => [Mood.goblin, `They listen to me not you! They know me bigger general!`],
        bentnoze => [Mood.goblin, `Me bigger general! They listen to me!`],
        wartface => [Mood.goblin, `Human! What colour armour they wearing out there?`],
        player => [Mood.neutral, `Half of them are wearing red and half of them green.`],
        wartface => [Mood.goblin, `Shut up human! They wearing green armour really! Human lying because he scared of you!`],
        bentnoze => [Mood.goblin, `Human scared of me not you? Then you think me bigger general!`],
        wartface => [Mood.goblin, `What? Me mean...`],
        wartface => [Mood.goblin, `Shut up! Me bigger general!`],
        goTo('topics'),
    ],
    [
        wartface => [Mood.goblin, `We should wear green armour!`],
        bentnoze => [Mood.goblin, `Green armour? Are you stupid?`],
        wartface => [Mood.goblin, `You stupid! Only stupid goblins think red armour better!`],
        bentnoze => [Mood.goblin, `No they don't! Me think red armour better!`],
        wartface => [Mood.goblin, `That because you stupid!`],
        bentnoze => [Mood.goblin, `Me not stupid!`],
        wartface => [Mood.goblin, `Then why you not like green armour?`],
        bentnoze => [Mood.goblin, `Because red armour better!`],
        wartface => [Mood.goblin, `Only stupid goblins think that! You stupid!`],
        goTo('topics'),
    ],
    [
        wartface => [Mood.goblin, `Green armour best.`],
        bentnoze => [Mood.goblin, `No no red every time.`],
        wartface => [Mood.goblin, `Go away human, we busy.`],
        goTo('topics'),
    ],
    [
        bentnoze => [Mood.goblin, `Red armour best.`],
        wartface => [Mood.goblin, `No it has to be green!`],
        bentnoze => [Mood.goblin, `Go away human, we busy.`],
        goTo('topics'),
    ],
];

const peace = (back: ReturnType<GoTo<Label>>): DialogueTree => [
    player => [Mood.confused, `Wouldn't you prefer peace?`],
    wartface => [Mood.goblin, `Goblins not so good at peace. Maybe peace be okay though, as long as it peace wearing green armour.`],
    bentnoze => [Mood.goblin, `But green too much like skin. Nearly make you look naked!`],
    back,
];

/** The talk from the quarrel on. `wanted` is the colour asked for, once the quest is under way. */
const parts = (player: Player, wanted: Wanted | undefined, onHandingOver: () => void): Parts<Label> => {
    /** The question about the armour itself, which the quest's stage and the player's pack decide. */
    const aboutArmour = (goTo: GoTo<Label>): (string | DialogueTree)[] => {
        if (!wanted) {
            return [`Do you want me to pick an armour colour for you?`, [goTo('pick')]];
        }
        return player.inventory.has(wanted.mail)
            ? [`I have some ${wanted.colour} armour here.`, [...hasIt(wanted), execute(onHandingOver)]]
            : [`Where am I meant to get ${wanted.colour} armour?`, [goTo('howToGetIt')]];
    };
    const colour = wanted?.colour ?? 'orange';
    return {
        opener: goTo => quarrels(goTo)[randomBetween(0, 4)],
        looksFat: goTo => [
            player => [Mood.happy, `Yes, he looks fat!`],
            bentnoze => [Mood.goblin, `Ha ha! See, fatty? Even human think you fat!`],
            wartface => [Mood.goblin, `Me not care what human think! Human ugly!`],
            goTo('topics'),
        ],
        notFat: goTo => [
            player => [Mood.neutral, `No, he doesn't look fat.`],
            bentnoze => [Mood.goblin, `Shut up human! Wartface fat and human stupid!`],
            wartface => [Mood.goblin, `Shut up Bentnoze!`],
            goTo('topics'),
        ],
        topics: goTo => [
            options => [
                `Why are you arguing about the colour of your armour?`,
                [goTo('why')],
                `Wouldn't you prefer peace?`,
                [goTo('peace')],
                ...aboutArmour(goTo),
                `I'll leave you to it.`,
                [goTo('leave')],
            ],
        ],
        why: goTo => [
            player => [Mood.confused, `Why are you arguing about the colour of your armour?`],
            bentnoze => [
                Mood.goblin,
                `We decide to celebrate goblin new century by changing colour of our armour. Brown get boring after a bit. We want change.`,
            ],
            wartface => [
                Mood.goblin,
                `Problem is, we can't agree on new colour. We think maybe we use old goblin tribe colours, but Bentnoze from rubbish Thorobshuun tribe and me from much better Garagorshuun tribe.`,
            ],
            bentnoze => [Mood.goblin, `Thorobshuun tribe colour is red! Way better than silly green of Garagorshuun tribe.`],
            wartface => [Mood.goblin, `Shut up!`],
            goTo('moreTopics'),
        ],
        moreTopics: goTo => [
            options => [
                `What is the goblin new century?`,
                [goTo('newCentury')],
                `Wouldn't you prefer peace?`,
                [goTo('morePeace')],
                ...aboutArmour(goTo),
                `I'll leave you to it.`,
                [goTo('leave')],
            ],
        ],
        newCentury: goTo => [
            player => [Mood.quiz, `What is the goblin new century?`],
            bentnoze => [
                Mood.goblin,
                `Goblin century mark year of battle on Plain of Mud. That when Big High War God give goblin commandments.`,
            ],
            player => [Mood.quiz, `Big High War God?`],
            wartface => [Mood.goblin, `Big High War God is god for goblins. He take us and make us strong, not stupid like humans.`],
            bentnoze => [Mood.goblin, `Me bet Big High War God would pick red armour.`],
            wartface => [Mood.goblin, `Shut up! Big High War God would hate you!`],
            goTo('moreTopics'),
        ],
        peace: goTo => peace(goTo('topics')),
        morePeace: goTo => peace(goTo('moreTopics')),
        pick: goTo => [
            player => [Mood.confused, `Do you want me to pick an armour colour for you?`],
            wartface => [Mood.goblin, `Yes, as long as you pick green.`],
            bentnoze => [Mood.goblin, `No you have to pick red!`],
            goTo('colours'),
        ],
        colours: goTo => [
            options => [
                `You should wear red.`,
                [goTo('red')],
                `You should wear green.`,
                [goTo('green')],
                `What about a different colour?`,
                [goTo('different')],
                `I'll leave you to it.`,
                [goTo('leave')],
            ],
        ],
        red: goTo => [
            player => [Mood.neutral, `You should wear red.`],
            bentnoze => [Mood.goblin, `See? Even stupid human think red best. Now we all wear red!`],
            wartface => [Mood.goblin, `Human not know anything! If we wear red then whole village be ugly like YOU!`],
            bentnoze => [Mood.goblin, `Go away human. You not helping.`],
            goTo('colours'),
        ],
        green: goTo => [
            player => [Mood.neutral, `You should wear green.`],
            wartface => [Mood.goblin, `Green! We all wear green now, human has decided!`],
            bentnoze => [Mood.goblin, `Why we have to do what human say? He not boss of us!`],
            wartface => [Mood.goblin, `No but he agree with me!`],
            bentnoze => [Mood.goblin, `That prove you a filthy human-lover!`],
            wartface => [Mood.goblin, `Me hate humans! This human just happen to be right!`],
            bentnoze => [Mood.goblin, `Go away human. You not know anything.`],
            goTo('colours'),
        ],
        different: goTo => [
            player => [Mood.neutral, `What about a different colour?`],
            bentnoze => [Mood.goblin, `That would mean me wrong... but at least Wartface not right!`],
            wartface => [
                Mood.goblin,
                `Well Bentnoze never been right in his life. Still, maybe new colour good, but will have to see armour before decide.`,
            ],
            bentnoze => [Mood.goblin, `Human! You bring us armour in new colour!`],
            options => [
                `I can do that.`,
                [
                    player => [Mood.neutral, `I can do that.`],
                    execute(() => {
                        if (stageOf(player) === 0) {
                            player.setQuestProgress(QUEST_ID, Stage.wantsOrange);
                        }
                    }),
                    wartface => [Mood.goblin, `What colour we try?`],
                    bentnoze => [Mood.goblin, `Orange armour might be good.`],
                    wartface => [Mood.goblin, `Yep, bring us orange armour.`],
                    goTo('howToGetIt'),
                ],
                `Actually, I think I'll leave you to it.`,
                [player => [Mood.neutral, `Actually, I think I'll leave you to it.`]],
            ],
        ],
        howToGetIt: goTo => [
            player => [Mood.confused, `Where am I meant to get ${colour} armour?`],
            bentnoze => [Mood.goblin, `Well first you get goblin armour...`],
            wartface => [Mood.goblin, `...and then you dye it ${colour}!`],
            bentnoze => [Mood.goblin, `Even human should be able to work that out!`],
            goTo('where'),
        ],
        // Two choices, and the talk is over once the first is answered: a video of 7 October 2006 (CZ0g7pr1-9g, 0:41 to 0:51)
        where: goTo => [
            options => [`But where do I get goblin armour?`, [goTo('whereArmour')], `But where do I get dye?`, [goTo('whereDye')]],
        ],
        whereArmour: () => [
            player => [Mood.confused, `But where do I get goblin armour?`],
            wartface => [Mood.goblin, `There some spare armour around village somewhere. You can take that.`],
            bentnoze => [Mood.goblin, `It in crates somewhere. Can't remember which crates now.`],
        ],
        // UNVERIFIED (CQ-53): that this answer ends the talk too, and that the player says the choice as it stands: the video chooses
        // only the other, which does both. A film of this one chosen would settle it.
        whereDye: () => [
            player => [Mood.confused, `But where do I get dye?`],
            bentnoze => [Mood.goblin, `You go north of here into wilderness. There you find many ways to die!`],
            player => [Mood.neutral, `No, D-Y-E, not D-I-E.`],
            wartface => [Mood.goblin, `Stupid Bentnoze, you not know how to spell!`],
            bentnoze => [Mood.goblin, `Shut up Wartface!`],
            player => [Mood.neutral, `Do you know where I can get dye?`],
            bentnoze => [Mood.goblin, `Me not know where dye come from.`],
            player => [Mood.neutral, `Well where did you get your red and green dye from?`],
            wartface => [Mood.goblin, `Some goblin or other, he steal it. Say he steal it from old witch in Draynor Village.`],
            bentnoze => [Mood.goblin, `Maybe you can get more dye from her?`],
        ],
        leave: () => [player => [Mood.neutral, `I'll leave you to it.`]],
    };
};

const hasIt = ({ colour }: Wanted): DialogueTree => [player => [Mood.quiz, `I have some ${colour} armour here.`]];

/** The quest's scroll opens within a tick or two of the quest's end (Player.showWhenFree), and is the player's to close. */
const SCROLL_OPENS_IN = 2;
const scrollClosed = async (player: Player): Promise<void> => {
    await activeWorld.ticks(SCROLL_OPENS_IN);
    while (!player.hasLeft && player.interfaceState.hasModalOpen()) {
        await activeWorld.ticks(1);
    }
};

/**
 * Grubfoot tries the armour on; once he has (the cutscene played to its end) the generals keep the armour and want
 * the next colour, or, the brown, hand over the reward. Cut short, the player keeps the armour (2009scape takes it at
 * the cutscene's end). The scroll stands over the hut as the cutscene shows it, and the player is back in the village once it is
 * closed: two films, 25 May 2007 (FVdWI8uTVH8, 5:33 to 5:42) and 7 October 2006 (CZ0g7pr1-9g, 5:57 and 9:00).
 */
const tryItOn = async (player: Player, wanted: Wanted): Promise<void> => {
    const stage = stageOf(player);
    const handOver = async (): Promise<void> => {
        if (stageOf(player) !== stage || player.removeFirstItem(wanted.mail) === -1) {
            return;
        }
        player.setQuestProgress(QUEST_ID, wanted.next);
        if (wanted.next === 'complete') {
            await scrollClosed(player);
        }
    };
    await playCutscene(player, TRY_ONS[wanted.colour], { atEnd: handOver });
};

/** 2004scape's quest_gobdip_complete, 2009scape's GoblinDiplomacy.finish: 200 Crafting XP and a gold bar. */
export const goblinDiplomacyRewards = (player: Player): void => {
    player.skills.crafting.addExp(200);
    giveOrDrop(player, { itemId: gameId(GOLD_BAR), amount: 1 });
};

/**
 * After the quest, one of five picked at random (the OSRS wiki's transcript of them; its other three follow a quest of
 * 2007).
 */
const AFTERWARDS: DialogueTree[] = [
    [
        bentnoze => [Mood.goblin, `Shut up Grubfoot!`],
        grubfoot => [Mood.goblin, `But me not say anything!`],
        wartface => [Mood.goblin, `Shut up Grubfoot!`],
        bentnoze => [Mood.goblin, `Shut up Wartface!`],
        wartface => [Mood.goblin, `Shut up Bentnoze!`],
        grubfoot => [Mood.goblin, `Shut up generals!`],
        bentnoze => [Mood.goblin, `Shut up Grubfoot!`],
        wartface => [Mood.goblin, `Shut up Grubfoot!`],
        player => [Mood.angry, `Shut up goblins!`],
    ],
    [
        bentnoze => [Mood.goblin, `What we do now Wartface?`],
        wartface => [Mood.goblin, `Me dunno... maybe we change armour colour again.`],
        bentnoze => [Mood.goblin, `Human, what colour you think best?`],
        player => [Mood.quiz, `What about brown?`],
        wartface => [Mood.goblin, `Yeah brown is nice.`],
        bentnoze => [Mood.goblin, `Thanks human.`],
    ],
    [
        bentnoze => [Mood.goblin, `Our soldiers need better weapons. We give them all warhammers!`],
        wartface => [Mood.goblin, `No no give them battleaxes!`],
        bentnoze => [Mood.goblin, `Axes stupid! They things you cut wood with!`],
        wartface => [Mood.goblin, `But hammers things you put nails in wood with! At least axes sharp!`],
        bentnoze => [Mood.goblin, `You not need sharp when you have strong goblin swinging big lump of iron!`],
        player => [Mood.neutral, `Do you want me to...`],
        wartface => [Mood.goblin, `Shut up human, we sort this one out ourselves!`],
    ],
    [
        wartface => [Mood.goblin, `Me tell Mudknuckles make worm stew for dinner.`],
        bentnoze => [Mood.goblin, `Me not like worm stew! Tell him make beetle pie!`],
        wartface => [Mood.goblin, `Beetle pie give you wind! You smell bad enough already!`],
    ],
    [
        wartface => [Mood.goblin, `Now you've solved our argument, we gotta think of something else to do.`],
        bentnoze => [Mood.goblin, `Yep, we bored now.`],
    ],
];

export const talkToGenerals: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const participants = speakers(player, npc);
    if (stage === 'complete') {
        await dialogue(
            [...participants, { npc: grubfootFor(stage), key: 'grubfoot' }],
            AFTERWARDS[randomBetween(0, AFTERWARDS.length - 1)],
        );
        return;
    }
    const wanted = wantedAt(stage);
    let handingOver = false;
    await converse(
        participants,
        parts(player, wanted, () => (handingOver = true)),
        'opener',
    );
    if (wanted && handingOver && player.inventory.has(wanted.mail)) {
        await tryItOn(player, wanted);
    }
};

/**
 * Goblin mail used on a general (the OSRS transcript): the colour they asked for is tried on; another colour is the
 * wrong one.
 */
export const armourOnGenerals: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const wanted = wantedAt(stageOf(player));
    if (!wanted) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const participants = speakers(player, npc);
    if (item.itemId !== gameId(wanted.mail)) {
        await dialogue(participants, [
            player => [Mood.quiz, `What do you think of this colour?`],
            bentnoze => [Mood.goblin, `That wrong colour.`],
            wartface => [Mood.goblin, `We tell you get ${wanted.colour} armour.`],
        ]);
        return;
    }
    if ((await dialogue(participants, hasIt(wanted))) && player.inventory.has(wanted.mail)) {
        await tryItOn(player, wanted);
    }
};
