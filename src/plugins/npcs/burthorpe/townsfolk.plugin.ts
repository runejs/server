import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Burthorpe's people, as they are to one who has not done Death Plateau, which is not built: the townsfolk, the castle's cook, servant and
 * guards, and the White Knight who hangs about outside. Lost City 377's citizen_burthrope.rs2, death_cook.rs2, death_servant.rs2,
 * death_guard.rs2 and death_white_knight.rs2. The knight (OSRS 3250 t4777 to t4780), the servant (3252 t3953) and the cook (3252 t4076) are
 * recorded alike, faces too, but that the cook is no longer flirted with: OSRS took that out in October 2022.
 */
const CITIZENS = ['rs:breoca', 'rs:ceolburg', 'rs:hild', 'rs:hygd', 'rs:ocga', 'rs:penda'];
const CASTLE_GUARDS = ['rs:guard:1076', 'rs:guard:1077'];

const ANSWERS: DialogueTree[] = [
    [npc => [Mood.angry, `Let me at 'em!`]],
    [npc => [Mood.angry, `Go away!`]],
    [npc => [Mood.happy, `Hi!`]],
    [npc => [Mood.scared, `The Imperial Guard can no longer protect us!`]],
    [npc => [Mood.scared, `The trolls are coming!`]],
    [npc => [Mood.scared, `Trolls!`]],
    [npc => [Mood.angry, `The White Knights will soon have control!`]],
    [npc => [Mood.scared, `The trolls took my baby son!`]],
    [npc => [Mood.neutral, `Hello stranger.`]],
    [npc => [Mood.scared, `Run!`]],
    [npc => [Mood.angry, `Trolls? Schmolls!`]],
    [npc => [Mood.happy, `Welcome to Burthorpe!`], player => [Mood.happy, `Thanks!`]],
];
const citizen = (): DialogueTree => [player => [Mood.neutral, `Hi!`], ...ANSWERS[randomBetween(0, ANSWERS.length - 1)]];

const cook = ({ appearance }: Player): DialogueTree =>
    appearance.gender === 0
        ? [
              player => [Mood.quiz, `What's cooking, good looking?`],
              npc => [Mood.neutral, `The stew for the servant's main meal.`],
              player => [Mood.confused, `Um...er...see you later.`],
              npc => [Mood.happy, `Bye.`],
          ]
        : [player => [Mood.happy, `Nice to see a female cook.`], npc => [Mood.happy, `I know, I had to work hard to get this position.`]];

const servant: DialogueTree = [
    player => [Mood.happy, `Hi!`],
    npc => [Mood.happy, `Hi!`],
    npc => [Mood.sad, `Look, I'd better not talk. I'll get in trouble.`],
    npc => [Mood.neutral, `If you want someone to show you round the castle ask Eohric, the Head Servant.`],
];

const whiteKnight: DialogueTree = [
    player => [Mood.happy, `Hi!`],
    npc => [Mood.neutral, `Hi!`],
    player => [Mood.neutral, `So, what you up to out here?`],
    npc => [Mood.shifty, `Oh...er...nothing!`],
];

const onDuty: NpcInteractionActionHook & { type: 'npc_interaction' } = {
    type: 'npc_interaction',
    npcs: CASTLE_GUARDS,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler: ({ player }) => player.sendMessage(`The guard won't talk whilst on duty.`),
};

export default {
    pluginId: 'rs:burthorpe_townsfolk',
    hooks: [
        plainTalk(CITIZENS, citizen),
        plainTalk('rs:eadburg', cook),
        plainTalk('rs:servant', servant),
        plainTalk('rs:white_knight:1092', whiteKnight),
        onDuty,
    ],
} as ContentPlugin;
