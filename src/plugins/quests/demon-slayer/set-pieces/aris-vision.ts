import type { Player } from '@engine/world/actor/player/player';
import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { ensureIncantation, spoken } from './incantation';

/**
 * Gypsy Aris's vision: Wally at the stone circle as Delrith was summoned, his incantation (the player's own: the one
 * Aris goes on to tell them), and his boast. From 2009scape's GypsyArisDialogue (case 200 on) on the circle's region
 * (12852, base 3200,3328): Wally at base+31,40 facing west, his strike 4603 (qip_ds_wally_cutscene), a fade, then
 * by the stone at base+28,40 facing south-west with 4604 (2009scape's choice: qip_ds_recieving_silverlight). The lines
 * are the OSRS wiki transcript's. Song 196, Wally the Hero (no music region names it: `rs:song_196`), plays through: the OSRS wiki puts it on this vision.
 *
 * 2009scape's camera numbers are its own engine's; ours stand south-west of the circle and look at Wally, then come
 * in over the stone. Aris narrates from off stage, as 2009scape shows her head over the circle.
 */
const ARIS = 'rs:gypsy_aris';

export const arisVision = (incantation: string[]): Cutscene =>
    Cutscene.parse({
        id: 'demon_slayer_aris_vision',
        stage: { around: { x: 3227, y: 3369 }, radiusChunks: 1 },
        player: { at: { x: 3226, y: 3366 }, face: 'EAST' },
        actors: {
            wally: { npc: 'rs:wally', at: { x: 3231, y: 3368 }, face: 'WEST', enters: 5 },
        },
        steps: [
            { at: 0, song: 'rs:song_196' },
            { at: 0, camera: { moveTo: { x: 3223, y: 3363, height: 420 }, lookAt: { x: 3229, y: 3368, height: 150 } } },
            {
                at: 4,
                dialogue: [
                    {
                        who: 'npc',
                        npc: ARIS,
                        text: 'Wally managed to arrive at the stone circle just as Delrith was summoned by a cult of chaos druids...',
                    },
                ],
            },
            { at: 5, dialogue: [{ who: 'npc', actor: 'wally', emote: 'ANGRY', text: 'Die, foul demon!' }] },
            { at: 6, actor: 'wally', anim: 4603 },
            {
                at: 8,
                dialogue: [
                    { who: 'npc', actor: 'wally', text: 'Now, what was that incantation again?' },
                    { who: 'npc', actor: 'wally', text: `${spoken(incantation)}!` },
                ],
            },
            { at: 9, fade: 'out' },
            { at: 13, actor: 'wally', teleport: { x: 3228, y: 3368 } },
            { at: 13, actor: 'wally', face: { x: 3227, y: 3367 } },
            { at: 13, camera: { moveTo: { x: 3225, y: 3364, height: 520 }, lookAt: { x: 3228, y: 3368, height: 120 } } },
            { at: 13, fade: 'in' },
            { at: 17, actor: 'wally', anim: 4604 },
            { at: 17, dialogue: [{ who: 'npc', actor: 'wally', emote: 'HAPPY', text: 'I am the greatest demon slayer EVER!' }] },
            {
                at: 18,
                dialogue: [
                    {
                        who: 'npc',
                        npc: ARIS,
                        text: 'By reciting the correct magical incantation, and thrusting Silverlight into Delrith while he was newly summoned, Wally was able to imprison Delrith in the stone block in the centre of the circle.',
                    },
                ],
            },
        ],
        length: 20,
    });

/** Plays the vision for the player, with their incantation (made now if it was not yet). */
export const playArisVision = (player: Player): Promise<CutsceneOutcome> => playCutscene(player, arisVision(ensureIncantation(player)));
