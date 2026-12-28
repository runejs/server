import { soundId } from '@engine/config/config-handler';
import { dialogue } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { edmondSpeaker } from './speakers';
import { Stage, comesTo, seesPipeOpen } from './stages';

/**
 * The grill pulled off the sewer pipe, on a copy of the sewer the player has to themselves: the words over their heads and the dark before
 * and after are RuneScape's transcript's; the movements, the three lengths of rope and the grill that hangs on the first are the 435's, by
 * Jagex's names, fitted together by rune-js-cutscenes (quest-plague-city-and-biohazard.md, section 9): only on these two tiles is there rope
 * under the hands, and only with these movements do the lengths join.
 *
 * UNVERIFIED (CB-118): that the player is the one in front (2009scape's alone), a tick between the counts, and that "Pull!" begins the
 * movement. No source has a camera here, so none moves. A film of 24 May 2008, 3rX3qTywbIQ, would settle all of it.
 */
const PIPE_END = { x: 2514, y: 9739 };
const IN_FRONT = { x: 2514, y: 9740 };
const BEHIND = { x: 2514, y: 9741 };
const LIFTS_AND_PULLS = 3187;
const STRAIGHT_ROPE_LIFTS = 3188;
const HANGING_ROPE_LIFTS = 3189;
const ROPES = [
    { id: 11416, at: PIPE_END, anim: HANGING_ROPE_LIFTS },
    { id: 11412, at: IN_FRONT, anim: STRAIGHT_ROPE_LIFTS },
    { id: 11414, at: BEHIND, anim: STRAIGHT_ROPE_LIFTS },
];
const SOUTHWARDS = 2;
const PULLS_AT = 6;
/** The grill's fall is through in six; nobody is moved before the seventh. */
const WHEW_AT = PULLS_AT + 7;

export const thePull = (): Cutscene =>
    Cutscene.parse({
        id: 'plague_city_pull',
        stage: { around: { ...IN_FRONT, level: 0 } },
        player: { at: IN_FRONT, face: 'SOUTH' },
        actors: { edmond: { npc: 'rs:edmond', at: BEHIND, face: 'SOUTH' } },
        steps: [
            ...ROPES.map(({ id, at }) => ({ at: 0, object: { add: { id, at, rotation: SOUTHWARDS } } })),
            { at: PULLS_AT - 3, actor: 'player', say: '1...' },
            { at: PULLS_AT - 2, actor: 'player', say: '2...' },
            { at: PULLS_AT - 1, actor: 'player', say: '3...' },
            { at: PULLS_AT, actor: 'player', say: 'Pull!', anim: LIFTS_AND_PULLS },
            { at: PULLS_AT, actor: 'edmond', anim: LIFTS_AND_PULLS },
            ...ROPES.map(({ id, at, anim }) => ({ at: PULLS_AT, object: { animate: { id, at, anim } } })),
            { at: PULLS_AT, sound: { id: soundId('rs:sound/plague_pull_grill') } },
            { at: WHEW_AT, actor: 'edmond', say: 'Whew!' },
        ],
        length: WHEW_AT + 3,
    });

export const pullsGrill = async (player: Player): Promise<void> => {
    let isOff = false;
    try {
        await playCutscene(player, thePull(), {
            // The map's own rope and grill go in the dark: the first of the ropes that move has a grill of its own
            onTick: tick => {
                if (tick === 0) {
                    seesPipeOpen(player, true);
                }
            },
            onPutBack: () => {
                isOff = true;
                comesTo(player, Stage.openedPipe);
            },
        });
    } finally {
        seesPipeOpen(player, false);
    }
    if (!isOff || !player.inWorld) {
        return;
    }
    await dialogue(
        [player, edmondSpeaker(player)],
        [
            edmond => [
                Mood.happy,
                `Once you're in the city look for my old friend, Jethick. I expect he'll help you. Send him my regards; I haven't seen him since before Elena was born.`,
            ],
            player => [Mood.happy, `Thanks, I will.`],
        ],
    );
};
