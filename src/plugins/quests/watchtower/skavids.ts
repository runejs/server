import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { type BitName, Stage, has, isDone, note, reaches, stageOf } from './stages';
import { talksWith } from './talk';
import { Crystal, gives, holds } from './things';

/** The skavids and their tongue: skavid.rs2. The scared one names five words, four others are answered, and the mad ones let nobody by who has not learnt it. */
export const SCARED = 'rs:scared_skavid';
export const MAD = 'rs:mad_skavid';
const WORDS = ['Cur.', 'Ar.', 'Ig.', 'Nod.', 'Gor.'];
interface Lesson {
    bit: BitName;
    says: string;
    answer: string;
    /** As it is answered rightly, and whenever it is spoken to again. */
    rightly: string;
    again: string;
}
const LESSONS: Record<string, Lesson> = {
    'rs:skavid:865': { bit: 'ig', says: `Cur bidith...`, answer: 'Ig.', rightly: `Ig!\nBidith ig!`, again: `Bidith ig!` },
    'rs:skavid:866': { bit: 'ar', says: `Gor cur...`, answer: 'Ar.', rightly: `Ar,\nAr cur!`, again: `Ar cur!` },
    'rs:skavid:867': { bit: 'cur', says: `Bidith tanath...`, answer: 'Cur.', rightly: `Cur,\ncur tanath!`, again: `Cur tanath!` },
    'rs:skavid:868': { bit: 'nod', says: `Tanath gor...`, answer: 'Nod.', rightly: `Nod,\nGor nod!`, again: `Gor nod!` },
};
export const TEACHERS = Object.keys(LESSONS);
const TRIES = 'The skavid is trying to communicate...';
const tells = (player: Player, line: string): DialogueTree[number] => execute(() => player.sendMessage(line));
const speaksSkavid = (player: Player): boolean => has(player, 'knowsWords', 'ar', 'ig', 'cur', 'nod');

const lesson = (player: Player, { bit, says, answer, rightly, again }: Lesson): DialogueTree => {
    if (has(player, bit)) {
        return [
            npc => [Mood.bored, again],
            tells(player, isDone(player) ? 'You have already learned the skavid language.' : 'You have already talked to this skavid.'),
        ];
    }
    if (!has(player, 'knowsWords')) {
        return [
            npc => [Mood.bored, says],
            player => [Mood.neutral, `???`],
            tells(player, TRIES),
            tells(player, `You don't know any skavid words yet!`),
        ];
    }
    const replies = WORDS.flatMap(word => [
        word,
        [
            player => [Mood.neutral, word],
            ...(word === answer
                ? [
                      execute(() => {
                          note(player, bit);
                          player.sendMessage('It seems the skavid understood you.');
                      }),
                      npc => [Mood.happy, rightly],
                  ]
                : [npc => [Mood.neutral, `???`], tells(player, 'It seems that was the wrong reply.')]),
        ] as DialogueTree,
    ]);
    return [npc => [Mood.bored, says], tells(player, TRIES), options => replies];
};
export const talkToTeacher = ({ player, npc }: NpcInteractionAction): Promise<void> =>
    talksWith(player, npc, () => lesson(player, LESSONS[npc.key]));

const DISBELIEF = `I don't believe you, hand it over!`;
const MERCY = `Okay, okay, I'm not going to hurt you.`;
const scared = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [npc => [Mood.happy, `Ah, master.\nYou did well to understand our language.`]];
    }
    if (speaksSkavid(player)) {
        return [
            npc => [Mood.happy, `Master, my kinsmen tell me you have learned skavid.\nYou should speak to the mad ones in their cave.`],
        ];
    }
    if (has(player, 'knowsWords')) {
        return [
            npc => [Mood.happy, `Master, how are you doing learning our language?`],
            player => [Mood.happy, `I am studying the speech of your kind...`],
        ];
    }
    return [
        npc => [Mood.shock, `Tanath cur, tanath cur!`],
        player => [Mood.neutral, `???`],
        npc => [Mood.sad, `Don't hurt me, don't hurt me!`],
        player => [Mood.neutral, `Stop moaning, creature.\nI know about you skavids -\nyou serve those monsters, the ogres.`],
        npc => [Mood.shock, `Please don't touch me!`],
        player => [Mood.angry, `You have something that belongs to me...`],
        npc => [Mood.shock, `I don't have anything; please believe me!`],
        player => [Mood.bored, `Somehow, I find your words hard to believe.`],
        npc => [Mood.shifty, `I'm begging your kindness; I don't have it!`],
        options => [
            DISBELIEF,
            [
                player => [Mood.angry, DISBELIEF],
                npc => [Mood.shock, `Ahhhhh, help!`],
                player => [Mood.sad, `Oh great, I'm not getting anywhere.`],
            ],
            MERCY,
            [
                player => [Mood.happy, MERCY],
                npc => [Mood.happy, `Thank you, kind one.`],
                npc => [Mood.neutral, `I'll tells you where that things you wants is.\nThe mad skavids have it in their cave in the city.`],
                npc => [
                    Mood.neutral,
                    `You will have to learn skavid,\notherwise they will not talks to you.\nMake sure you remembers all that you hear.`,
                ],
                npc => [Mood.neutral, `Let me tells you the most common skavid words...`],
                npc => [Mood.neutral, `Ar, nod, gor, ig, cur.`],
                npc => [Mood.neutral, `Those will gets you started...`],
                execute(() => note(player, 'knowsWords')),
            ],
        ],
    ];
};
export const talkToScared = ({ player, npc }: NpcInteractionAction): Promise<void> => talksWith(player, npc, () => scared(player));

/** Both games' transcripts have all four; Lost City's script never says the last, by a slip. */
const GREETINGS = [
    { says: `Ar cur...`, answer: 'Gor.' },
    { says: `Bidith ig...`, answer: 'Cur.' },
    { says: `Cur tanath...`, answer: 'Bidith.' },
    { says: `Gor nod...`, answer: 'Tanath.' },
];
const UPSETS = 'Ar.';
const LOST_IT = `But I've lost it!`;
const OKAY = `Oh, okay then.`;
const hasGivenCrystal = (player: Player): DialogueTree => [
    npc => [Mood.confused, `What, you gots the crystal...`],
    options => [
        LOST_IT,
        [
            player => [Mood.sad, LOST_IT],
            leadTo(() =>
                isDone(player) || holds(player, Crystal.skavid) || player.bank.has(Crystal.skavid)
                    ? [npc => [Mood.confused, `I haves no more for you.`]]
                    : [
                          npc => [Mood.confused, `Alright, take this one then...`],
                          execute(() => gives(player, Crystal.skavid)),
                          item => [Crystal.skavid, `The skavid gives you a crystal.`],
                      ],
            ),
        ],
        OKAY,
        [player => [Mood.neutral, OKAY], npc => [Mood.neutral, `You be on your way, then.`]],
    ],
];
const answersWell = (player: Player): DialogueTree => [
    npc => [Mood.happy, `Heh-heh! So you speak a little skavid eh?\nI'm impressed, here take this prize...`],
    execute(() => {
        if (stageOf(player) < Stage.hasSkavidCrystal) {
            gives(player, Crystal.skavid);
            reaches(player, Stage.hasSkavidCrystal);
        }
    }),
    item => [Crystal.skavid, `The skavid gives you a large crystal.`],
];
const mad = (player: Player): DialogueTree => {
    if (stageOf(player) >= Stage.hasSkavidCrystal) {
        return hasGivenCrystal(player);
    }
    if (!speaksSkavid(player)) {
        return [
            npc => [Mood.happy, `Tanath gor ar bidith?`],
            player => [Mood.neutral, `???`],
            tells(player, 'You cannot communicate with the skavid.'),
            tells(player, `It seems you haven't learned enough of their language yet...`),
        ];
    }
    const { says, answer } = GREETINGS[randomBetween(0, GREETINGS.length - 1)];
    const replies = ['Cur.', UPSETS, 'Bidith.', 'Tanath.', 'Gor.'].flatMap(word => {
        const next: DialogueTree =
            word === UPSETS
                ? [tells(player, 'It seems your response has upset the skavid.'), npc => [Mood.neutral, `Grrr!`]]
                : word === answer
                  ? answersWell(player)
                  : [tells(player, 'The response was wrong.'), npc => [Mood.neutral, `???`]];
        return [word, [player => [Mood.neutral, word], ...next] as DialogueTree];
    });
    return [npc => [Mood.bored, says], options => replies];
};
export const talkToMad = ({ player, npc }: NpcInteractionAction): Promise<void> => talksWith(player, npc, () => mad(player));
