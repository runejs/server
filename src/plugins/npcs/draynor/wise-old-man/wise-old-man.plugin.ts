import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { WISE_OLD_MAN, hasMetHim, meetsHim } from './acquaintance';
import { looksAt } from './looks-at';
import { SOME_OTHER_TIME, asksSomething, farewell } from './tales';

/**
 * The Wise Old Man of Draynor Village, in the game since 6 June 2005: how he is met, and what may be asked of him. Both games' transcripts; all that is
 * known of him in October 2006 is on one page, plans/server/review/place-wise-old-man.md. What he says of his quests (Swan Song, Garden of Tranquillity,
 * Recipe for Disaster) is theirs to add, and nobody can have done every quest, for his cape.
 */
const LOOK_AT_THIS = "I've got something I'd like you to look at.";

const introduction = (player: Player): DialogueTree => [
    player => [Mood.quiz, "So you're a wise old man, huh?"],
    man => [Mood.angry, "Less of the 'old' man, if you please!"],
    man => [Mood.neutral, 'But yes, I suppose you could say that. I prefer to think of myself as a sage.'],
    player => [Mood.quiz, "So what's a sage doing here?"],
    man => [
        Mood.neutral,
        "I've spent most of my life studying this world in which we live. I've strode through the depths of the deadliest dungeons, roamed the murky jungles of Karamja, meditated on the glories of Saradomin on Entrana, and read dusty tomes in the Library of Varrock.",
    ],
    man => [Mood.neutral, "Now I'm not as young as I used to be, I'm settling here where it's peaceful."],
    ...(questProgressOf(player, 'rs:vampire_slayer') === 'complete'
        ? []
        : [man => [Mood.sad, "It's a pity about that vampire that keeps attacking the village. At least Saradomin protects me."]]),
    player => [Mood.happy, "That's quite an exciting life you've had."],
    man => [Mood.neutral, 'Exciting? Yes, I suppose so.'],
    man => [Mood.quiz, "Now I'm here, perhaps I could offer you the benefit of my experience and wisdom?"],
    player => [Mood.happy, 'Thanks! So you can help me?'],
    man => [
        Mood.neutral,
        "Well, I imagine you've gathered up quite a lot of stuff on your travels. Things you used for quests a long time ago that you don't need now.",
    ],
    // Where Jagex's own variable changes
    execute(() => meetsHim(player)),
    man => [Mood.neutral, "If you like, I can look through your bank and see if there's anything you can chuck away."],
    man => [
        Mood.neutral,
        "Alternatively, you can bring items here and show them to me. If I see that it's something you don't need, I'll let you know. I might even be willing to buy it.",
    ],
    player => [Mood.quiz, "So you'll help me clear junk out of my bank?"],
    man => [Mood.happy, "Yes, that's right. Or I'd be happy to chat with you about the wonders of this world!"],
];

const talk = (player: Player): DialogueTree => [
    man => [Mood.happy, `Greetings, ${player.displayName}.`],
    ...(hasMetHim(player) ? [] : introduction(player)),
    options => [
        LOOK_AT_THIS,
        [
            player => [Mood.neutral, LOOK_AT_THIS],
            man => [Mood.happy, "Jolly good. Give it to me, and I'll tell you anything I know about it."],
        ],
        ...asksSomething,
        SOME_OTHER_TIME,
        farewell(player),
    ],
];

export default {
    pluginId: 'rs:wise_old_man',
    hooks: [plainTalk(WISE_OLD_MAN, talk), { type: 'item_on_npc', npcs: WISE_OLD_MAN, walkTo: true, handler: looksAt }],
} satisfies ContentPlugin;
