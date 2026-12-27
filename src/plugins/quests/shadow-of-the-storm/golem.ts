import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { addSkullUse } from '@plugins/quests/the-golem/golem';
import { waitsThere } from '@plugins/quests/waits-there';
import { Golem, SIGIL, Stage, carries, isDone, stageOf, stateOf, update } from './stages';
import { handsSigil, talkToHelper } from './walks-off';

/**
 * The clay golem of Uzer, who saw what became of Josef (572 t1016 to 1023), and who cannot come along before the scroll that forbids it is
 * out of his head (572 t1262 to 1283, 3333 t2295 to 2316). His own quest has the rest of him.
 */
const KILNS = 4;
/** In the tick after the first of the two boxes (572 t1271, 1272; one more in 3333). */
const SEARCHES = 0;
const SCROLL_SOUND = 'rs:sound/golem_program';

const whyHates: DialogueTree = [
    player => [Mood.quiz, `Why does Badden hate you?`],
    golem => [Mood.neutral, `I do not know. I heard him say that Saradomin hates all artificial creatures.`],
    golem => [Mood.neutral, `It was not always so. When I was new, the priests of Saradomin praised the ingenuity of the golem-builders.`],
    golem => [
        Mood.happy,
        `I paraded through the city with my siblings, all painted in bright colours, and they blessed us with holy water as we prepared for battle.`,
    ],
    golem => [
        Mood.sad,
        `He should know that I could never hurt him. The first command in a golem's mind is that it cannot allow a human being to come to harm.`,
    ],
];

const ofTheWizards: DialogueTree = [
    player => [Mood.quiz, `Do you know anything about the dark wizards who arrived here?`],
    golem => [Mood.neutral, `Some of them were curious about me when they arrived, but since then they have ignored me.`],
    golem => [
        Mood.sad,
        `As they passed me I felt a sense of dark foreboding, something I have not felt since the great enemy was nearby. I fear they are planning some great evil.`,
    ],
];

const theBookIsHidden = (player: Player): void => {
    if (stageOf(player) === Stage.knowsOfBook) {
        update(player, { kiln: randomBetween(0, KILNS - 1) });
        player.setQuestProgress('rs:shadow_of_the_storm', Stage.knowsOfKiln);
    }
};

const lastNight = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Did you see anything happen last night?`],
    golem => [
        Mood.neutral,
        `I saw one of the men in dark robes run out of the temple. He looked very frightened and I feared for his safety.`,
    ],
    execute(() => theBookIsHidden(player)),
    golem => [
        Mood.neutral,
        `He was carrying a large book. He started to head out into the desert, but then turned back and hid the book in one of the broken kilns in which my kind were created long ago.`,
    ],
    golem => [
        Mood.shock,
        `Then another man came out of the temple. He said magical words and threw a fireball at the first man, turning him to dust!`,
    ],
    golem => [Mood.sad, `I should have saved him, but I was not fast enough to throw myself in the path of the fireball.`],
    player => [Mood.quiz, `Which kiln did he hide the book in?`],
    golem => [Mood.sad, `I cannot remember. The shock of seeing a human being killed wiped the details of the incident from my memory.`],
];

const friendlyFace = (player: Player): DialogueTree => [
    golem => [Mood.neutral, `It is good to see a friendly face here. The priest has said nothing to me but 'Get ye away, foul construct!'`],
    options => [
        `Why does Badden hate you?`,
        whyHates,
        `Do you know anything about the dark wizards who arrived here?`,
        ofTheWizards,
        ...(stageOf(player) >= Stage.knowsOfBook ? [`Did you see anything happen last night?`, [leadTo(lastNight)]] : []),
    ],
];

const whyForbidden: DialogueTree = [
    options => [
        `But I really need you to.`,
        [
            player => [Mood.sad, `But I really need you to!`],
            golem => [Mood.neutral, `A golem cannot disobey the commands in its mind!`],
            leadTo(() => whyForbidden),
        ],
        `Why is it forbidden?`,
        [
            player => [Mood.quiz, `Why is it forbidden?`],
            golem => [Mood.neutral, `I do not know. I was not privy to the thoughts of my designers, and now they cannot be asked.`],
            leadTo(() => whyForbidden),
        ],
        `I could just reprogram you again.`,
        [
            player => [Mood.neutral, `I could just reprogram you again.`],
            golem => [
                Mood.neutral,
                `That is true. Perhaps if you opened my head and removed the instruction concerning the portal I would be able to help you.`,
            ],
            golem => [
                Mood.neutral,
                `But there must have been a reason why my builders imposed this restriction. I do not know what would happen to me if I went through the portal.`,
            ],
            leadTo(() => whyForbidden),
        ],
    ],
];

const isForbidden = (player: Player): DialogueTree => [
    golem => [Mood.sad, `I cannot do that. It is forbidden for a golem to enter the portal.`],
    execute(() => stateOf(player).golem === Golem.unasked && update(player, { golem: Golem.refused })),
    leadTo(() => whyForbidden),
];

const isWilling = (player: Player): DialogueTree => [
    golem => [Mood.happy, `What are we waiting for? What do I need to do?`],
    ...(carries(player, SIGIL)
        ? ([player => [Mood.neutral, `Take this demonic sigil and go through the portal.`], handsSigil(player)] as DialogueTree)
        : ([player => [Mood.neutral, `I need to get you a demonic sigil.`], golem => [Mood.neutral, `I will wait.`]] as DialogueTree)),
];

const inTheStorm = (player: Player): DialogueTree => [
    golem => [Mood.neutral, `I sensed a great darkness, as of a demon revelling in its moment of triumph.`],
    golem => [
        Mood.neutral,
        `And now this sandstorm appears, the likes of which I have not seen in three thousand years. What can it mean?`,
    ],
    player => [Mood.neutral, `Denath was Agrith-Naar all along! We've accidentally helped him get back to his own dimension!`],
    golem => [
        Mood.sad,
        `It is a terrible thing for a demon to be victorious. I wish there was something I could do to rectify the situation.`,
    ],
    player => [Mood.quiz, `You could help me summon the demon again so I could kill him!`],
    ...(stateOf(player).golem === Golem.reprogrammed ? isWilling(player) : isForbidden(player)),
];

/** From the wizards' coming until the demon is dead; before and after he has what his own quest gives him to say. */
export const talkToGolem: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage < Stage.started || stage >= Stage.demonDead || isDone(player)) {
        return PASS;
    }
    return talkToHelper(player, npc, 'golem', stage >= Stage.denathGone ? inTheStorm(player) : friendlyFace(player));
};

/** Whether the implement opens his head for the scroll in it, and not for The Golem's program. */
const wantsScrollOut = (player: Player): boolean => stageOf(player) >= Stage.denathGone && stateOf(player).golem === Golem.refused;

const takesScrollOut: itemOnNpcActionHandler = async ({ player }) => {
    const looks = dialogue([player], [text => `You open the golem's head and search through the dusty scrolls inside...`], { held: true });
    if (!(await looks) || !(await waitsThere(player, SEARCHES))) {
        return;
    }
    update(player, { golem: Golem.reprogrammed });
    player.playSound(SCROLL_SOUND);
    await dialogue(
        [player],
        [text => `You find one that says <col=800000>'THOU SHALT NOT ENTER THE PORTAL OF THAMMARON'</col>, and remove it.`],
    );
};

addSkullUse(action => {
    if (!wantsScrollOut(action.player)) {
        return false;
    }
    void takesScrollOut(action);
    return true;
});
