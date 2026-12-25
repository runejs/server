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
 * Generals Bentnoze and Wartface, each with his own lines whoever is clicked: Wartface wants green, Bentnoze red. The talk is
 * that of three films: 7 October 2006 (CZ0g7pr1-9g), 25 May 2007 (FVdWI8uTVH8) and 13 March 2013 (4AmdpaX2yb0, 0:17 to 0:52), which
 * is the game of August 2007 and shows the quest taken on. The OSRS wiki's transcript is a later rewriting: it has other
 * words at the offer, a way out of each menu and more to ask. 2009scape agrees with the films wherever they can be
 * compared. What no film chooses is Lost City 377's, and OSRS's only where that has nothing. Moods: goblin chat, and 2004scape's for the player where it has the line.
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

type Label =
    | 'opener'
    | 'looksFat'
    | 'notFat'
    | 'topics'
    | 'why'
    | 'peace'
    | 'pick'
    | 'colours'
    | 'red'
    | 'green'
    | 'howToGetIt'
    | 'where'
    | 'whereArmour'
    | 'whereDye';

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
        options => [`Yes, he looks fat.`, [goTo('looksFat')], `No, he doesn't look fat.`, [goTo('notFat')]],
    ],
    [
        wartface => [Mood.goblin, `I tell all goblins in village to wear green armour now!`],
        bentnoze => [Mood.goblin, `They not listen to you! I already tell them wear red armour!`],
        wartface => [Mood.goblin, `They listen to me not you! They know me bigger general!`],
        bentnoze => [Mood.goblin, `Me bigger general! They listen to me!`],
        wartface => [Mood.goblin, `Human! What colour armour they wearing out there?`],
        player => [Mood.neutral, `Half of them are wearing red and half of them green.`],
        wartface => [Mood.goblin, `Shut up human! They wearing green armour really! Human lying because he scared of you!`],
        bentnoze => [Mood.goblin, `Human scared of me not you! Then you think me bigger general!`],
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

/** The talk from the quarrel on. `wanted` is the colour asked for, once the quest is under way. */
const parts = (player: Player, wanted: Wanted | undefined, onHandingOver: () => void): Parts<Label> => {
    /** The question about the armour itself, which the quest's stage and the player's pack decide. */
    const aboutArmour = (goTo: GoTo<Label>): (string | DialogueTree)[] => {
        if (!wanted) {
            return [`Do you want me to pick an armour colour for you?`, [goTo('pick')]];
        }
        return player.inventory.has(wanted.mail)
            ? // UNVERIFIED (CQ-99): without a full stop, which the spoken line has: wsmyzUKOY14 (2013), 3:12 to 3:14, 3:59 and 4:36
              [`I have some ${wanted.colour} armour here`, [...hasIt(wanted), execute(onHandingOver)]]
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
            ],
        ],
        // UNVERIFIED (MF-144): this answer and the next, and that they lead back to the choice: Lost City 377's, 2009scape much the
        // same. The films have both questions in the menu and ask neither. A film of either would settle it.
        why: goTo => [
            player => [Mood.confused, `Why are you arguing about the colour of your armour?`],
            bentnoze => [
                Mood.goblin,
                `We decide to celebrate goblin new century by changing colour of our armour, brown get boring after a bit.\nWe want change.`,
            ],
            wartface => [Mood.goblin, `Problem is they want different change to us.`],
            goTo('topics'),
        ],
        peace: goTo => [
            player => [Mood.confused, `Wouldn't you prefer peace?`],
            wartface => [Mood.goblin, `Yeah peace is good as long as it peace wearing green armour.`],
            bentnoze => [Mood.goblin, `But green too much like skin. Nearly make you look naked!`],
            goTo('topics'),
        ],
        pick: goTo => [
            player => [Mood.confused, `Do you want me to pick an armour colour for you?`],
            wartface => [Mood.goblin, `Yes as long as you pick green.`],
            bentnoze => [Mood.goblin, `No you have to pick red!`],
            goTo('colours'),
        ],
        colours: goTo => [
            options => [
                `You should wear red`,
                [goTo('red')],
                `You should wear green`,
                [goTo('green')],
                `What about a different colour?`,
                [
                    player => [Mood.neutral, `What about a different colour? Not green or red?`],
                    bentnoze => [Mood.goblin, `That would mean me wrong... but at least Wartface not right!`],
                    wartface => [Mood.goblin, `Me dunno what that look like. Have to see armour before we decide.`],
                    bentnoze => [Mood.goblin, `Human! You bring us armour in new colour!`],
                    wartface => [Mood.goblin, `What colour we try?`],
                    bentnoze => [Mood.goblin, `Orange armour might be good.`],
                    execute(() => {
                        if (stageOf(player) === 0) {
                            player.setQuestProgress(QUEST_ID, Stage.wantsOrange);
                        }
                    }),
                    wartface => [Mood.goblin, `Yep bring us orange armour.`],
                ],
            ],
        ],
        // UNVERIFIED (MF-144): what they say to red and to green, and that it leads back to the choice: the OSRS transcript's alone.
        // The film of 2013 has both in the menu and takes neither; Lost City and 2009scape have none. A film of either would settle it.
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
        howToGetIt: goTo => [
            player => [Mood.confused, `Where am I meant to get ${colour} armour?`],
            bentnoze => [Mood.goblin, `Well first you get goblin armour...`],
            wartface => [Mood.goblin, `...And then you dye it ${colour}!`],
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
        // UNVERIFIED (CQ-53): the answer, which 2009scape has and ends the talk with, and OSRS's transcript nearly the same: the
        // video chooses only the other. A film of this one chosen would settle it.
        whereDye: () => [
            player => [Mood.confused, `But where do I get dye?`],
            bentnoze => [Mood.goblin, `You go north of here into wilderness. There you find many ways to die!`],
            player => [Mood.neutral, `No, D-Y-E, not D-I-E.`],
            wartface => [Mood.goblin, `Stupid Bentnoze, you not know how to spell!`],
            bentnoze => [Mood.goblin, `Shut up Wartface!`],
            player => [Mood.neutral, `Do you know where I can get dye though?`],
            bentnoze => [Mood.goblin, `Me not know where dye come from.`],
            player => [Mood.neutral, `Well where did you get your red and green dye from?`],
            wartface => [Mood.goblin, `Some goblin or other, he steal it. Say he steal it from old witch in Draynor Village.`],
            bentnoze => [Mood.goblin, `Maybe you can get more dye from her?`],
        ],
    };
};

const hasIt = ({ colour }: Wanted): DialogueTree => [player => [Mood.quiz, `I have some ${colour} armour here.`]];

/** The quest's scroll opens within a tick or two of the quest's end (Player.showWhenFree), and is the player's to close. */
const SCROLL_OPENS_IN = 2;
/**
 * Until the scroll is closed, and no tick longer: the level-up that waits for it comes a tick after, and is to be seen back in the
 * village, as on both films.
 */
const scrollClosed = async (player: Player): Promise<void> => {
    const open = (): boolean => !player.hasLeft && player.interfaceState.hasModalOpen();
    for (let tick = 0; tick < SCROLL_OPENS_IN && !open(); tick++) {
        await activeWorld.ticks(1);
    }
    while (open()) {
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
