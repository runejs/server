import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { TRY_ONS } from './cutscenes';
import { GENERALS, GOLD_BAR, QUEST_ID, Stage, type Wanted, stageOf, wantedAt } from './stages';

/**
 * Generals Bentnoze and Wartface: 2009scape's GoblinGeneralDialogue. It speaks of the general clicked ("base") and
 * the other one; Wartface wants green, Bentnoze red. Where 2009scape's lines are broken the OSRS transcript's are used:
 * its "Not @ocolor!" gives the other general's colour (OSRS: the clicked one's), its "@oname"/"@bname" were never
 * filled in, and Wartface's "They wearing green armour really!" stays green whoever says it. Its intro is cut short
 * after the third line by a slip (the line count is compared with the number of intros); the whole intro is said
 * here, as the OSRS transcript has it. The peace answer is 2004scape's and the OSRS wiki's: 2009scape's ("as long as
 * it peace wearing my armour", "his color too ugly") is its own colour-free rewording. Moods: goblin chat, and
 * 2004scape's for the player where it has the line.
 */

type General = 'bentnoze' | 'wartface';

interface Sides {
    /** The general clicked and the other, by name. */
    base: string;
    other: string;
    /** The colour each wants. */
    colour: string;
    otherColour: string;
}

const NAMES: { [general in General]: string } = { bentnoze: 'Bentnoze', wartface: 'Wartface' };
const COLOURS: { [general in General]: string } = { bentnoze: 'red', wartface: 'green' };

const capitalised = (text: string): string => text[0].toUpperCase() + text.slice(1);

/** Which general an NPC is, and the pair it belongs to (the chatheads of the other come from the same pair). */
const generalOf = (npc: Npc): { general: General; pair: (typeof GENERALS)[keyof typeof GENERALS] } => {
    const pair = Object.values(GENERALS).find(each => each.bentnoze === npc.key || each.wartface === npc.key) ?? GENERALS.rework;
    return { general: pair.wartface === npc.key ? 'wartface' : 'bentnoze', pair };
};

/** The generals as dialogue speakers: by role (base, other) and by name (bentnoze, wartface). */
const talkWith = (player: Player, npc: Npc) => {
    const { general, pair } = generalOf(npc);
    const otherGeneral: General = general === 'wartface' ? 'bentnoze' : 'wartface';
    const sides: Sides = {
        base: NAMES[general],
        other: NAMES[otherGeneral],
        colour: COLOURS[general],
        otherColour: COLOURS[otherGeneral],
    };
    const keyOf = (which: General) => (which === general ? npc : pair[which]);
    const participants = [
        player,
        { npc, key: 'base' },
        { npc: pair[otherGeneral], key: 'other' },
        { npc: keyOf('bentnoze'), key: 'bentnoze' },
        { npc: keyOf('wartface'), key: 'wartface' },
    ];
    return { sides, talk: (tree: DialogueTree) => dialogue(participants, tree) };
};

/** 2009scape's four quarrels, one picked at random each time. */
const intros = ({ base: baseName, other: otherName, colour, otherColour }: Sides): DialogueTree[] => [
    [
        base => [Mood.goblin, `${capitalised(colour)} armour best.`],
        other => [Mood.goblin, `No it has to be ${otherColour}.`],
        base => [Mood.goblin, `Go away human, we busy.`],
    ],
    [
        base => [Mood.goblin, `I tell all goblins in village to wear ${colour} armour now!`],
        other => [Mood.goblin, `They not listen to you! I already tell them wear ${otherColour} armour!`],
        base => [Mood.goblin, `They listen to me not you! They know me bigger general!`],
        other => [Mood.goblin, `Me bigger general! They listen to me!`],
        base => [Mood.goblin, `Human! What colour armour they wearing out there?`],
        player => [Mood.neutral, `Half of them wearing red and half of them green.`],
        base => [Mood.goblin, `Shut up human! They wearing ${colour} armour really! Human lying because he scared of you!`],
        other => [Mood.goblin, `Human scared of me not you? Then you think me bigger general!`],
        base => [Mood.goblin, `What? Me mean...`],
        base => [Mood.goblin, `Shut up! Me bigger general!`],
    ],
    [
        base => [Mood.goblin, `All goblins should wear ${colour} armour!`],
        other => [Mood.goblin, `Not ${colour}! ${capitalised(colour)} armour make you look fat.`],
        base => [Mood.goblin, `Everything make YOU look fat!`],
        other => [Mood.goblin, `Shut up!`],
        base => [Mood.goblin, `Fatty!`],
        other => [Mood.goblin, `SHUT UP!`],
        base => [Mood.goblin, `Even this human think you look fat! Don't you, human?`],
        player => [Mood.neutral, `Um...`],
        player => [Mood.neutral, `No, he doesn't look fat.`],
        base => [Mood.goblin, `Shut up human! ${otherName} fat and human stupid!`],
        other => [Mood.goblin, `Shut up ${baseName}!`],
    ],
    [
        other => [Mood.goblin, `${capitalised(otherColour)} armour best.`],
        base => [Mood.goblin, `No no ${colour} every time.`],
        other => [Mood.goblin, `Go away human, we busy.`],
    ],
];

const whyArguing: DialogueTree = [
    player => [Mood.confused, `Why are you arguing about the colour of your armour?`],
    base => [
        Mood.goblin,
        `We decide to celebrate goblin new century by changing colour of our armour, brown get boring after a bit. We want change.`,
    ],
    other => [Mood.goblin, `Problem is they want different change to us.`],
];

const preferPeace: DialogueTree = [
    player => [Mood.confused, `Wouldn't you prefer peace?`],
    wartface => [Mood.goblin, `Yeah peace is good as long as it peace wearing green armour.`],
    bentnoze => [Mood.goblin, `But green too much like skin. Nearly make you look naked!`],
];

const pickAColour = (player: Player, { other: otherName, colour, otherColour }: Sides): DialogueTree => [
    player => [Mood.confused, `Do you want me to pick an armour colour for you?`],
    base => [Mood.goblin, `Yes as long as you pick ${colour}.`],
    other => [Mood.goblin, `No you have to pick ${otherColour}!`],
    player => [Mood.neutral, `What about a different colour? Not green or red?`],
    base => [Mood.goblin, `That would mean me wrong... but at least ${otherName} not right!`],
    other => [Mood.goblin, `Me dunno what that look like. Have to see armour before we decide.`],
    base => [Mood.goblin, `Human! You bring us armour in new colour!`],
    other => [Mood.goblin, `What colour we try?`],
    base => [Mood.goblin, `Orange armour might be good.`],
    execute(() => player.setQuestProgress(QUEST_ID, Stage.wantsOrange)),
    other => [Mood.goblin, `Yes bring us orange armour.`],
];

const whereToGetIt = ({ base: baseName, other: otherName }: Sides, { colour }: Wanted): DialogueTree => [
    player => [Mood.confused, `Where am I meant to get ${colour} armour?`],
    base => [Mood.goblin, `Well first you get goblin armour...`],
    other => [Mood.goblin, `...And then you dye it ${colour}!`],
    base => [Mood.goblin, `Even human should be able to work that out!`],
    options => [
        `But where do I get goblin armour?`,
        [
            player => [Mood.confused, `But where do I get goblin armour?`],
            base => [Mood.goblin, `There some spare armour around village somewhere. You can take that.`],
            other => [Mood.goblin, `It in crates somewhere. Can't remember which crates now.`],
        ],
        `But where do I get dye?`,
        [
            player => [Mood.confused, `But where do I get dye?`],
            other => [Mood.goblin, `You go north of here into wilderness. There you find many ways to die!`],
            player => [Mood.neutral, `No, D-Y-E, not D-I-E.`],
            base => [Mood.goblin, `Stupid ${otherName}, you not know how to spell!`],
            other => [Mood.goblin, `Shut up ${baseName}!`],
            player => [Mood.neutral, `Do you know where I can get dye though?`],
            other => [Mood.goblin, `Me not know where dye come from.`],
            player => [Mood.neutral, `Well where did you get your red and green dye from?`],
            base => [Mood.goblin, `Some goblin or other, he steal it. Say he steal it from old witch in Draynor Village.`],
            other => [Mood.goblin, `Maybe you can get more dye from her?`],
        ],
    ],
];

const hasIt = ({ colour }: Wanted): DialogueTree => [player => [Mood.quiz, `I have some ${colour} armour here.`]];

/**
 * Grubfoot tries the armour on; once he has (the cutscene played to its end) the generals keep the armour and want
 * the next colour, or, the brown, hand over the reward. Cut short, the player keeps the armour (2009scape takes it at
 * the cutscene's end).
 */
const tryItOn = async (player: Player, wanted: Wanted): Promise<void> => {
    const stage = stageOf(player);
    if ((await playCutscene(player, TRY_ONS[wanted.colour])) !== 'finished') {
        return;
    }
    if (stageOf(player) !== stage || player.removeFirstItem(wanted.mail) === -1) {
        return;
    }
    player.setQuestProgress(QUEST_ID, wanted.next);
};

/** 2004scape's quest_gobdip_complete, 2009scape's GoblinDiplomacy.finish: 200 Crafting XP and a gold bar. */
export const goblinDiplomacyRewards = (player: Player): void => {
    player.skills.crafting.addExp(200);
    giveOrDrop(player, { itemId: gameId(GOLD_BAR), amount: 1 });
};

export const talkToGenerals: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const { sides, talk } = talkWith(player, npc);
    if (stage === 'complete') {
        await talk([
            base => [Mood.goblin, `Now you've solved our argument we gotta think of something else to do.`],
            other => [Mood.goblin, `Yep, we bored now.`],
        ]);
        return;
    }
    const intro = intros(sides)[randomBetween(0, 3)];
    const wanted = wantedAt(stage);
    if (!wanted) {
        await talk([
            ...intro,
            options => [
                `Why are you arguing about the colour of your armour?`,
                whyArguing,
                `Wouldn't you prefer peace?`,
                preferPeace,
                `Do you want me to pick an armour colour for you?`,
                pickAColour(player, sides),
            ],
        ]);
        return;
    }
    const carried = player.inventory.has(wanted.mail);
    let handingOver = false;
    await talk([
        ...intro,
        options => [
            `Why are you arguing about the colour of your armour?`,
            whyArguing,
            `Wouldn't you prefer peace?`,
            preferPeace,
            ...(carried
                ? [`I have some ${wanted.colour} armour here.`, [...hasIt(wanted), execute(() => (handingOver = true))]]
                : [`Where am I meant to get ${wanted.colour} armour?`, whereToGetIt(sides, wanted)]),
        ],
    ]);
    if (handingOver && player.inventory.has(wanted.mail)) {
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
    const { talk } = talkWith(player, npc);
    if (item.itemId !== gameId(wanted.mail)) {
        await talk([
            player => [Mood.quiz, `What do you think of this colour?`],
            bentnoze => [Mood.goblin, `That wrong colour.`],
            wartface => [Mood.goblin, `We tell you get ${wanted.colour} armour.`],
        ]);
        return;
    }
    if ((await talk(hasIt(wanted))) && player.inventory.has(wanted.mail)) {
        await tryItOn(player, wanted);
    }
};
