import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import {
    CRAFTING_LEVEL,
    Priest,
    SIGIL,
    SILVERLIGHT,
    Stage,
    carries,
    hasAnySilverlight,
    hasCraft,
    hasMendedGolem,
    hasSlainDelrith,
    isDone,
    setStage,
    stageOf,
    stateOf,
    update,
} from './stages';
import { handsSigil, talkToHelper } from './walks-off';

/**
 * Father Reen: by the bank of Al Kharid until Denath's group has taken the player in, in Uzer from then on (572 t602 to 618 and t1250 to
 * 1260, 3333 t1343 on).
 */
const him = (player: Player): string => (player.appearance.gender === 0 ? 'him' : 'her');

const handsSwordOver = (player: Player): void => giveOrDrop(player, { itemId: gameId(SILVERLIGHT), amount: 1 });

const recognises: DialogueTree = [
    reen => [Mood.quiz, `I believe you still have the magical sword Silverlight?`],
    player => [Mood.quiz, `The sword I used to defeat the demon Delrith? Yes, I still have it.`],
];
const isGivenIt = (player: Player): DialogueTree => [
    reen => [Mood.quiz, `Now, do you recognise this sword?`],
    execute(() => handsSwordOver(player)),
    text => `Reen hands you a shining silver sword.`,
    player => [Mood.shock, `Silverlight! That's the sword I used to defeat the demon Delrith!`],
];

const theJob = (player: Player): DialogueTree => [
    player => [Mood.happy, `That's me!`],
    reen => [Mood.happy, `Thank Saradomin I found you!`],
    ...(hasAnySilverlight(player) || player.bank.has(SILVERLIGHT) ? recognises : isGivenIt(player)),
    reen => [Mood.happy, `There is an urgent task that only you can do - and only with Silverlight!`],
    reen => [
        Mood.neutral,
        `My partner Badden and I have been observing the dark wizard Denath, who we believe has been preparing to summon the powerful demon Agrith-Naar.`,
    ],
    reen => [
        Mood.neutral,
        `A week ago he took a group of apprentice dark wizards and moved to Uzer, the lost city in the desert. We think he's going to use the city's ancient temple to summon the demon!`,
    ],
    player => [Mood.quiz, `So you want me to stop him?`],
    reen => [Mood.shifty, `Stop him? No! We want you to wait until Agrith-Naar is summoned and then kill him once and for all!`],
    reen => [
        Mood.neutral,
        `Let me explain. Agrith-Naar is not an ordinary demon. He has immense magical powers, and he can use these powers to influence the mortal plane.`,
    ],
    reen => [Mood.happy, `This summoning is our chance to rid the world of his evil influence!`],
    execute(() => {
        setStage(player, Stage.started);
        update(player, { badden: Priest.inUzer });
    }),
    reen => [Mood.neutral, `You should go to Uzer and find Badden at once. I'll follow once I've finished some business here.`],
];

/**
 * UNVERIFIED (CQ-110 o): what one hears who may not begin yet. That it takes both quests and the level is Jagex's. The words before each quest are
 * the RuneScape wiki's transcript of him by himself (revision 36850119, 20 October 2025), of a later game; the faces are ours. Below the level
 * nobody has any: he says his first line and offers nothing, and a message in the game's form names it. A film of somebody without The Golem
 * speaking to him would settle it.
 */
const seesGreatThings: DialogueTree = [
    reen => [Mood.happy, `May Saradomin bless you! I can see you have many mighty adventures ahead of you.`],
];
const hasHeardOfThem = (player: Player): DialogueTree => [
    reen => [Mood.quiz, `Are you ${player.displayName}?`],
    player => [Mood.neutral, `Yes...`],
    reen => [Mood.happy, `I've heard all about how you killed the demon Delrith!`],
    reen => [
        Mood.neutral,
        `My partner Badden and I are observing another group of wizards, and we think they're planning to summon another demon.`,
    ],
    reen => [Mood.neutral, `They haven't found a place to perform their ritual yet, but when they do, we might need your help!`],
];
const lacksCraft = (player: Player): DialogueTree => [
    reen => [Mood.confused, `Excuse me, I'm looking for ${player.displayName}. I have an urgent job for ${him(player)}.`],
    execute(() => player.sendMessage(`You need a Crafting level of ${CRAFTING_LEVEL} to begin Shadow of the Storm.`)),
];

const firstTalk = (player: Player): DialogueTree => {
    if (!hasSlainDelrith(player)) {
        return seesGreatThings;
    }
    if (!hasMendedGolem(player)) {
        return hasHeardOfThem(player);
    }
    return hasCraft(player) ? looksForThem(player) : lacksCraft(player);
};

/**
 * UNVERIFIED (CQ-110 p): the two answers are the player's own next lines, as in the quests whose start is on film: The Restless Ghost (12 December
 * 2006) and Black Knights' Fortress (2007). OSRS asks "Start the Shadow of the Storm quest?" here (572 t604, 3333), as it does before every quest
 * since some later year. A film of 2006 or 2007 of the start would settle it.
 */
const looksForThem = (player: Player, whom = him(player)): DialogueTree => [
    reen => [Mood.confused, `Excuse me, I'm looking for ${player.displayName}. I have an urgent job for ${whom}.`],
    options => [
        `That's me!`,
        [leadTo(theJob)],
        `I'll let you know if I see ${whom}.`,
        [player => [Mood.neutral, `I'll let you know if I see ${whom}.`]],
    ],
];

/** UNVERIFIED (CQ-110 a): that he has it again and again, at every stage before the demon is dead, and for the black one too. */
const foundTheSword = (player: Player): DialogueTree => [
    reen => [Mood.angry, `You idiot! You lost Silverlight! I found it on the sand!`],
    execute(() => handsSwordOver(player)),
    reen => [Mood.neutral, `You need to take it with you and see Badden in Uzer.`],
];
const didYouGo: DialogueTree = [
    reen => [Mood.quiz, `Did you go to Uzer to see Badden?`],
    player => [Mood.neutral, `Not yet.`],
    reen => [Mood.scared, `You must hurry!`],
];

const sarcasm: DialogueTree = [
    player => [Mood.happy, `Don't worry, soon I'll have killed the demon and we can all go home!`],
    reen => [
        Mood.angry,
        `Summoning a demon! Those wizards make me sick! What kind of sad people would call on a supernatural being to solve their problems for them?`,
    ],
    player => [Mood.quiz, `Um, isn't that like what you do when you pray?`],
    reen => [
        Mood.confused,
        `What? No, that's totally different, because... um... because we always give thanks to Saradomin, even when he doesn't do anything!`,
    ],
    reen => [Mood.angry, `Not like those wizards! They're so full of themselves, with their fancy robes and their rituals!`],
    player => [Mood.quiz, `Um, isn't that like...`],
    reen => [Mood.angry, `No, it's totally different!`],
    reen => [
        Mood.neutral,
        `Anyway, there must be something wrong with the way they live in their little group and separate themselves from the rest of society. It can't be healthy.`,
    ],
    player => [Mood.shifty, `And that's *nothing* like you being a monk, of course.`],
    reen => [Mood.neutral, `No, nothing like that.`],
    reen => [
        Mood.angry,
        `Wait, are you being sarcastic? Because you should know that sarcasm is specifically forbidden in the holy book of Saradomin!`,
    ],
    player => [Mood.quiz, `Are you sure Saradomin was being serious about that bit?`],
    reen => [Mood.angry, `Shut up!`],
];

const tooHot: DialogueTree = [
    reen => [Mood.sad, `Phew! It's too hot for me out here. But at least I found my way through the desert!`],
    options => [
        `Why didn't you take the magic carpet?`,
        [
            player => [Mood.quiz, `Why didn't you take the magic carpet?`],
            reen => [Mood.scared, `Oh dear no, you won't get me up in one of those things! What if the magic failed?`],
        ],
        `Why don't you change out of your heavy robes?`,
        [
            player => [Mood.quiz, `Why don't you change out of your heavy robes?`],
            reen => [Mood.neutral, `But the rules of my order say I must wear them!`],
            player => [Mood.quiz, `Perhaps the rules were made in a colder place than this?`],
            reen => [Mood.angry, `Saradomin's rules are once and for all! It is not our place to question them!`],
        ],
        `Don't worry, soon I'll have killed the demon and we can all go home!`,
        sarcasm,
    ],
];

const takesIt = (player: Player): DialogueTree => [
    player => [
        Mood.angry,
        `Oh, don't be so simple-minded! You'll be summoning a demon in order to kill it, to rid the world of great evil!`,
    ],
    reen => [Mood.sad, `Well... all right.`],
    player => [Mood.neutral, `Now take this demonic sigil, and hurry inside!`],
    handsSigil(player),
];

const persuaded = (player: Player): DialogueTree => [
    options => [
        `But isn't that what you and Badden asked me to do?`,
        [
            player => [Mood.quiz, `But isn't that what you and Badden asked me to do?`],
            reen => [Mood.scared, `But things are different for me! I'm a monk! What if my order found out?`],
            leadTo(persuaded),
        ],
        `But the wizards will all die!`,
        [
            player => [Mood.scared, `But the wizards will all die! Now Agrith-Naar is in his own dimension he's killing them one by one!`],
            reen => [Mood.angry, `They should have known better than to join Denath in his evil schemes!`],
            leadTo(persuaded),
        ],
        `Oh, don't be so simple-minded!`,
        [leadTo(takesIt)],
    ],
];

const inTheStorm = (player: Player): DialogueTree => [
    reen => [Mood.scared, `What's happening? This sandstorm came out of nowhere!`],
    player => [Mood.neutral, `Denath was Agrith-Naar all along! Now he's back in his own dimension!`],
    reen => [Mood.scared, `Oh no! What can we do?`],
    player => [Mood.neutral, `You've got to help me perform the ritual again so I can kill him!`],
    reen => [Mood.confused, `Oh! Oh dear! I don't think I could take part in a demonic ritual!`],
    ...(carries(player, SIGIL)
        ? [leadTo(persuaded)]
        : ([
              player => [Mood.neutral, `I'll need to get you a demonic sigil anyway.`],
              reen => [Mood.shock, `A demonic sigil?!`],
          ] as DialogueTree)),
];

const treeFor = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        return firstTalk(player);
    }
    if (stage < Stage.demonDead && !hasAnySilverlight(player) && !player.bank.has(SILVERLIGHT)) {
        return foundTheSword(player);
    }
    if (stage < Stage.inGroup) {
        return didYouGo;
    }
    return stage >= Stage.denathGone && stateOf(player).reen === Priest.inUzer ? inTheStorm(player) : tooHot;
};

export const talkToReen: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!isDone(player)) {
        await talkToHelper(player, npc, 'reen', treeFor(player));
    }
};
