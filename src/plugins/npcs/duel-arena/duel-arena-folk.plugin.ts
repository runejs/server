import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Duel Arena's spectators (964-969), its injured fighter Zahwa and Hamid the monk. OSRS rewrote the arena in 2022
 * (the Emir's Arena), so the transcripts' revisions before that are the source, the moods Lost City 377's scripts':
 *
 * - The spectators: Transcript:Afrah's first revision (11205456, 2019), thirteen at random after the player's "Hi!",
 *   which duel_arena_spectator.rs2 (377 work) matches but for its "My favourite fighter is duel_mubariz!" (an
 *   internal name where the transcript has "Mubariz"). The two skeleton and handkerchief jokes the transcript has
 *   now came with the rework.
 * - Zahwa: Transcript:Zahwa (rev 14302169), eight at random, = zahwa.rs2.
 * - Hamid: Transcript:Hamid (first revision 11236722 = rev 15131473), = hamid.rs2 (377 work) but for "the monastery
 *   north of Falador" (the script's "a monastery").
 */
const SPECTATOR: DialogueTree[] = [
    [spectator => [Mood.happy, `Ooh. This is exciting!`], player => [Mood.happy, `Yup!`]],
    [
        spectator => [Mood.neutral, `I wouldn't want to be the poor guy that has to clean up after the duels.`],
        player => [Mood.neutral, `Me neither.`],
    ],
    [
        spectator => [Mood.neutral, `My son just won his first duel!`],
        player => [Mood.neutral, `Congratulations!`],
        spectator => [Mood.neutral, `He ripped his opponent in half!`],
        player => [Mood.neutral, `That's gotta hurt!`],
        spectator => [Mood.neutral, `He's only 10 as well!`],
        player => [Mood.neutral, `You gotta start 'em young!`],
    ],
    [spectator => [Mood.neutral, `Hmph.`]],
    [
        spectator => [Mood.happy, `My favourite fighter is Mubariz!`],
        player => [Mood.neutral, `The guy at the information kiosk?`],
        spectator => [Mood.happy, `Yeah! He rocks!`],
        player => [Mood.neutral, `Takes all sorts, I guess.`],
    ],
    [spectator => [Mood.happy, `Hi! I'm here to watch the duels!`], player => [Mood.happy, `Me too!`]],
    [
        spectator => [Mood.happy, `Did you know they think this place dates back to the second age?!`],
        player => [Mood.neutral, `Really?`],
        spectator => [Mood.happy, `Yeah. The guy at the information kiosk was telling me.`],
    ],
    [spectator => [Mood.angry, `Can't you see I'm watching the duels?`], player => [Mood.neutral, `I'm sorry!`]],
    [spectator => [Mood.happy, `Well. This beats doing the shopping!`]],
    [spectator => [Mood.happy, `Hi!`]],
    [
        spectator => [Mood.happy, `Knock knock!`],
        player => [Mood.neutral, `Who's there?`],
        spectator => [Mood.happy, `Boo.`],
        player => [Mood.neutral, `Boo who?`],
        spectator => [Mood.happy, `Don't cry, it's just me!`],
    ],
    [
        spectator => [Mood.happy, `Why did the skeleton burp?`],
        player => [Mood.neutral, `I don't know?`],
        spectator => [Mood.happy, `'Cause it didn't have the guts to fart!`],
    ],
    [spectator => [Mood.laugh, `Waaaaassssssuuuuupp?!.`]],
];

const ZAHWA: DialogueTree[] = [
    [player => [Mood.happy, `Hi!`], zahwa => [Mood.neutral, `Hi!`]],
    [player => [Mood.happy, `Hi!`], zahwa => [Mood.sad, `Ughhhh....`]],
    [
        player => [Mood.neutral, `Hi!`],
        zahwa => [Mood.neutral, `I could've 'ad 'im!`],
        player => [Mood.neutral, `Er...`],
        zahwa => [Mood.neutral, `I was robbed!`],
        player => [Mood.neutral, `Right.`],
        zahwa => [Mood.neutral, `It was rigged I tell you!`],
        player => [Mood.neutral, `Uh huh.`],
        zahwa => [Mood.neutral, `Leave me alone!`],
    ],
    [player => [Mood.neutral, `Are you alright?`], zahwa => [Mood.neutral, `NURSE!`]],
    [player => [Mood.neutral, `Are you alright?`], zahwa => [Mood.neutral, `Do I look alright?!`]],
    [player => [Mood.neutral, `Are you alright?`], zahwa => [Mood.neutral, `Yeh. The nurses here are...wonderful!`]],
    [player => [Mood.neutral, `Are you alright?`], zahwa => [Mood.neutral, `It's just a flesh wound!`]],
    [
        player => [Mood.confused, `Are you alright?`],
        zahwa => [Mood.sad, `Can't....go....on!`],
        zahwa => [Mood.sad, `Leave me behind!`],
        player => [Mood.confused, `I'll leave you here, OK?`],
        zahwa => [Mood.sad, `Oh. OK.`],
    ],
];

const HAMID: DialogueTree = [
    player => [Mood.neutral, `Hi!`],
    hamid => [Mood.neutral, `Hello traveller. How can I be of assistance?`],
    options => [
        `Can you heal me?`,
        [
            player => [Mood.neutral, `Can you heal me?`],
            hamid => [Mood.neutral, `You'd be better off speaking to one of the nurses.`],
            hamid => [Mood.neutral, `They are so... nice... afterall!`],
        ],
        `What's a Monk doing in a place such as this?`,
        [
            player => [Mood.neutral, `What's a Monk doing in a place such as this?`],
            hamid => [Mood.neutral, `Well don't tell anyone but I came here because of the nurses!`],
            player => [Mood.neutral, `Really?`],
            hamid => [Mood.neutral, `It beats being stuck in the monastery!`],
        ],
        `Which monastery do you come from?`,
        [
            player => [Mood.neutral, `Which monastery do you come from?`],
            hamid => [Mood.neutral, `I belong to the monastery north of Falador.`],
            player => [Mood.neutral, `You're a long way from home?`],
            hamid => [Mood.neutral, `Yeh. I miss the guys.`],
        ],
    ],
];

const spectator: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'spectator' }],
        [player => [Mood.neutral, `Hi!`], ...SPECTATOR[randomBetween(0, SPECTATOR.length - 1)]],
    );
};

const zahwa: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'zahwa' }], ZAHWA[randomBetween(0, ZAHWA.length - 1)]);
};

const hamid: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'hamid' }], HAMID);
};

export default {
    pluginId: 'rs:duel_arena_folk',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:ima', 'rs:sabeil', 'rs:jadid', 'rs:dalal', 'rs:afrah', 'rs:jeed'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: spectator,
        },
        { type: 'npc_interaction', npcs: 'rs:zahwa', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: zahwa },
        { type: 'npc_interaction', npcs: 'rs:hamid', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: hamid },
    ],
};
