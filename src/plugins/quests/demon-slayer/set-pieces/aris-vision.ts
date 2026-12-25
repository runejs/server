import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { ensureIncantation, spoken } from './incantation';

/**
 * Gypsy Aris's vision: Wally at the stone circle as Delrith was summoned, his incantation (the player's own: the one
 * Aris goes on to tell them), and his boast. The player plays Wally: their look is his (the appearance's NPC form, as
 * the recording's appearance block shows npc 5092, our 4664) for the length of the vision. Rebuilt from an OSRS
 * recording of it (cap1723, ticks 10409-10446): the tiles, the camera and its sway, the rumbling, the strike and its
 * sound, the boast with Silverlight's glint, its sound and the quest-complete jingle over Wally the Hero (song 196,
 * `rs:song_196`), the chat heads, the minimap and side tabs hidden throughout. The lines are the OSRS wiki
 * transcript's, as the recording shows them. Aris narrates from off stage. Each dialogue holds the vision's clock while
 * the player reads; the recording's next step comes on the click.
 */
const ARIS = 'rs:gypsy_aris';
const WALLY = 'rs:wally';
// Where the vision puts the player (t10413), and where Wally strikes from (t10417) and strikes (t10419)
const ARRIVAL = { x: 3225, y: 3371 };
const CHARGE = { x: 3225, y: 3363 };
const STRIKE = { x: 3227, y: 3367 };
// Sequences, the spot animation, the sounds and the jingle, by Jagex name (gamevals)
const WALLY_STRIKE = 4603; // qip_ds_wally_cutscene
const RECEIVING_SILVERLIGHT = 4604; // qip_ds_recieving_silverlight
const SWORD_GLINT = 778; // qip_ds_sword_glint
const RUMBLING = 1678;
const DS_WALLY_SWORD = 2989;
const EQUIP_SILVERLIGHT = 2990;
const QUEST_COMPLETE_1 = 152;
/*
 * The recording sways the camera on two axes (cap1723 CAM_SHAKE): its height (type 1) and its yaw (type 3: 0/90/1 at
 * the start, off with the cry, 0/2/50 with the question, off with the boast).
 */

export const arisVision = (incantation: string[]): Cutscene =>
    Cutscene.parse({
        id: 'demon_slayer_aris_vision',
        // The recording's copy, tile for tile: x 3216 to 3239, y 3360 to 3391, the ground and one floor above it
        stage: { around: { x: 3227, y: 3369 }, radiusChunks: 1, more: { north: 1 }, cut: 2 },
        player: { at: ARRIVAL },
        steps: [
            // t10409-10414: the minimap and tabs gone, the player is Wally, the camera on the circle and swaying. The light comes up
            // as Aris speaks, on the well beyond the circle, which stands there until she has been read (KcQD8oBqIE8, 7J-eNJ66auE)
            { at: 0, minimap: 'black' },
            { at: 0, tabs: 'hidden' },
            // t10413: there, and a tick more in the dark
            { at: 0, darkness: 4 },
            { at: 1, fade: 'in' },
            { at: 1, actor: 'player', transform: WALLY },
            { at: 1, song: 'rs:song_196' },
            { at: 1, camera: { moveTo: { x: 3227, y: 3369, height: 300 }, lookAt: { x: 3229, y: 3367, height: 250 } } },
            { at: 1, shake: { axis: 'height', jitter: 0, amplitude: 10, frequency: 10 } },
            { at: 1, shake: { axis: 'yaw', jitter: 0, amplitude: 90, frequency: 1 } },
            { at: 1, sound: { id: RUMBLING } },
            {
                at: 1,
                dialogue: [
                    {
                        who: 'npc',
                        npc: ARIS,
                        text: 'Wally managed to arrive at the stone circle just as Delrith was summoned by a cult of chaos druids...',
                    },
                ],
            },
            // t10417: Wally south of the circle, the camera sinking onto the table and its yaw sway stilled; his cry is a
            // box the game times, without continue
            { at: 1, shake: { axis: 'yaw', jitter: 0, amplitude: 0, frequency: 0 } },
            { at: 1, actor: 'player', teleport: CHARGE },
            { at: 1, camera: { lookAt: { x: 3227, y: 3367, height: 200 }, speed: { base: 2, scale: 10 } } },
            { at: 1, camera: { lookAt: { x: 3227, y: 3367, height: 100 }, speed: { base: 1, scale: 10 } } },
            { at: 1, sound: { id: RUMBLING } },
            { at: 1, dialogue: [{ who: 'npc', npc: WALLY, emote: 'ANGRY', text: 'Die, foul demon!', continue: false }] },
            // t10418-10419: he runs to the table, and strikes four ticks after his cry (t10421)
            { at: 2, actor: 'player', run: [{ x: 3226, y: 3365 }, STRIKE], ticks: 2 },
            { at: 5, actor: 'player', anim: WALLY_STRIKE },
            { at: 5, sound: { id: DS_WALLY_SWORD, delay: 10 } },
            // t10425: eight ticks after the cry, the camera down to the table and swaying faster
            { at: 9, camera: { moveTo: { x: 3227, y: 3369, height: 100 }, speed: { base: 2, scale: 10 } } },
            { at: 9, shake: { axis: 'height', jitter: 0, amplitude: 10, frequency: 5 } },
            { at: 9, shake: { axis: 'yaw', jitter: 0, amplitude: 2, frequency: 50 } },
            { at: 9, sound: { id: RUMBLING } },
            {
                at: 9,
                dialogue: [
                    { who: 'npc', npc: WALLY, emote: 'POMPOUS', text: 'Now, what was that incantation again?' },
                    { who: 'npc', npc: WALLY, emote: 'ANGRY', text: `${spoken(incantation)}!` },
                ],
            },
            // t10432: dark for four ticks
            { at: 9, fade: 'out' },
            // t10436: light again at once on the boast: the sway stopped, Silverlight raised with its glint and sound,
            // the quest's jingle over the song
            { at: 13, darkness: 0 },
            { at: 13, shake: { axis: 'height', jitter: 0, amplitude: 0, frequency: 0 } },
            { at: 13, shake: { axis: 'yaw', jitter: 0, amplitude: 0, frequency: 0 } },
            { at: 13, sound: { id: RUMBLING } },
            { at: 13, camera: { moveTo: { x: 3225, y: 3363, height: 500 }, lookAt: { x: 3227, y: 3367, height: 200 } } },
            { at: 13, actor: 'player', anim: RECEIVING_SILVERLIGHT, gfx: { id: SWORD_GLINT, height: 0 } },
            { at: 13, sound: { id: EQUIP_SILVERLIGHT } },
            { at: 13, jingle: QUEST_COMPLETE_1 },
            {
                at: 13,
                dialogue: [
                    { who: 'npc', npc: WALLY, emote: 'HAPPY', text: 'I am the greatest demon slayer EVER!' },
                    {
                        who: 'npc',
                        npc: ARIS,
                        emote: 'HAPPY',
                        text: 'By reciting the correct magical incantation, and thrusting Silverlight into Delrith while he was newly summoned, Wally was able to imprison Delrith in the stone block in the centre of the circle.',
                    },
                ],
            },
        ],
        length: 14,
    });

/** Plays the vision for the player, with their incantation (made now if it was not yet). */
export const playArisVision = (player: Player): Promise<CutsceneOutcome> => playCutscene(player, arisVision(ensureIncantation(player)));
