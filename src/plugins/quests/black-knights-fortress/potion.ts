import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { setVarbit } from '@engine/util/varbits';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { playCutscenes } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import {
    BLACK_CAT,
    CABBAGE,
    CAPTAIN,
    CAULDRON_SABOTAGED,
    CAULDRON_VARBIT,
    DRAYNOR_CABBAGE,
    GRELDO,
    QUEST_ID,
    Stage,
    WITCH,
    potionSpoilt,
    setStage,
    stageOf,
} from './stages';

/**
 * The secret weapon, as the 2006 rework has it: the grill the player listens at to the witch and the Black Knights'
 * captain (witchgrill, 2342), and the hole above her cauldron (blackknighthole, 2336) a cabbage is thrown down. The
 * lines are the OSRS wiki's transcript of the quest; 2009scape's BKFortressPlugin and BKListenDialogue for the moods
 * and the listening; Jagex's names (gamevals) for the rework's animations, spot animations and sounds.
 */

/**
 * The player bends to listen (dttd_bend_to_listen_at_door), two ticks on stays bent as the first voice is heard, and stands up
 * again after the last: OSRS recording 469 (revision 233), as TSPS reads it; bent and up again on film, 1Z7QAs_ydIY (1 August
 * 2007) 4:50.4 to 4:55.
 */
const BENDING_TO_LISTEN = 4195;
const BENT_LISTENING = 4552;
const STANDING_UP = 4197;
const BENDS_FOR = 2;

const voices = (player: Player) => [
    player,
    { npc: CAPTAIN, key: 'captain' },
    { npc: WITCH, key: 'witch' },
    { npc: GRELDO, key: 'greldo' },
    { npc: BLACK_CAT, key: 'cat' },
];

const thePlan: DialogueTree = [
    captain => [Mood.quiz, `So... how's the secret weapon coming along?`],
    witch => [Mood.happy, `The invincibility potion is almost ready...`],
    witch => [Mood.happy, `It's taken me FIVE YEARS, but it's almost ready.`],
    witch => [Mood.neutral, `Greldo the Goblin here is just going to fetch the last ingredient for me.`],
    witch => [Mood.neutral, `It's a specially grown cabbage grown by my cousin Helda who lives in Draynor Manor.`],
    witch => [Mood.neutral, `The soil there is slightly magical and it gives the cabbages slight magical properties....`],
    witch => [Mood.shock, `...not to mention the trees!`],
    witch => [
        Mood.neutral,
        `Now remember Greldo, only a Draynor Manor cabbage will do! Don't get lazy and bring any old cabbage, THAT would ENTIRELY wreck the potion!`,
    ],
    // UNVERIFIED (CQ-101): RVpmQL_ZljY (12 March 2013), 5:44; Old School's transcript has "Mithreth"
    greldo => [Mood.goblin, `Yeth, Mithtreth.`],
];

/** After the cabbage: the transcript gives these no moods, so they are the words'. */
const ruined: DialogueTree = [
    // UNVERIFIED (CQ-7): the faces in this talk are read from the words; the OSRS transcript has none.
    witch => [Mood.angry, `It's RUINED! All that work, FIVE years down the drain, who was it! I'll find them and when I do....`],
    captain => [Mood.scared, `Erm.. maybe we can save some of it?`],
    witch => [
        Mood.angry,
        `SAVE some of it? Are you mad!? That cabbage was a normal cabbage, it spoilt the whole thing and now I have to start all over again!`,
    ],
    captain => [Mood.scared, `No need to... get upset... you're scaring the cat.`],
    witch => [Mood.angry, `'The CAT'? She's not 'THE CAT'!`],
    witch => [Mood.happy, `She's Maemi... aren't you dear....`],
    cat => [Mood.neutral, `Purrr....`],
];

/**
 * Listen-at: once sent to spy, the plan, which moves the quest on as its last line closes; once the potion is spoilt,
 * the witch's fury. Otherwise there is nothing to hear (2004scape's line).
 */
export const listenAtGrill: objectInteractionActionHandler = async ({ player }) => {
    const quest = player.getQuest(QUEST_ID);
    const stage = stageOf(player);
    const spoilt = potionSpoilt(quest.progress, quest.complete);
    if (stage !== Stage.started && !spoilt) {
        player.sendMessage(`I can't hear much right now.`);
        return;
    }
    player.playAnimation(BENDING_TO_LISTEN);
    await player.delayManager.applyDelay(BENDS_FOR);
    player.playAnimation(BENT_LISTENING);
    const heard = await dialogue(voices(player), spoilt ? ruined : thePlan);
    if (heard) {
        player.playAnimation(STANDING_UP);
    }
    if (heard && stageOf(player) === Stage.started) {
        setStage(player, Stage.heardPlan);
    }
};

/*
 * The cabbage cutscene, as OSRS recorded it (rev 240/241 RSProx recordings and a rev 243 playthrough, via OpenRune's
 * BlackKnightsScene, PR #454 and #530), with the 435 cache's own pieces by Jagex's names. In the shared world: the
 * throw (bkf_throw_cabbage 4553, bkfortress_cabbage_thrown 771 on the player at 96), the cabbage flying to the hole
 * (bkfortress_cabbage_travel 772 from the player to 3031,3507 on the floor above the cauldron: heights 130 to 0, from
 * client cycle 96 to 196, angle 55, progress 60) and BK_throw_cabbage; five ticks. Then the scene, on a private copy
 * of the fortress: the player put at 3017,3497 facing the witch, the camera at once over 3035,3499 at 1500 looking
 * at 3032,3505 at 300 (rates 100/100), and jingle 5, "Ruined Potion"; eleven ticks after two more, the witch's line;
 * two ticks, BK_cabbage_hit; three, the captain's and the witch's; one, the cabbage falling from 3032,3507 into the
 * cauldron at 3031,3507 (heights 500 to 50, cycles 0 to 100, angle 192, progress 128), the bubbles
 * (bkfortress_cauldron_cabbage_bubbles 773) on the cauldron a hundred cycles on, and BK_cabbage_land; five, the
 * cauldron sabotaged (varbit 2494), "My potion!" and her emote_cry (860); one, the captain's line and his
 * emote_panic (2105), and the cat's "Meow!". The sounds are the films' of 2013 (below). The 435's projectile heights are in fours (130 is 32,
 * 500 is 125, 50 is 12). The recording holds the song "silence" under the jingle, as here, and starts "Knightmare"
 * after the scene: that song came out on 24 July 2007 with King's Ransom and is not in the 435, so the area's own song
 * comes back.
 *
 * Between the throw and the scene the picture goes black, and again at the end; the minimap is black and the side tabs are
 * gone from the throw to the end: videos of 28 February, 1 August and 23 November 2007 (6RNx7Sbut8A, 1Z7QAs_ydIY,
 * vNPISjaWfvQ).
 */
const THROWING = 4553;
const CABBAGE_THROWN = 771;
const CABBAGE_TRAVEL = 772;
const CAULDRON_BUBBLING = 773;
const WITCH_CRIES = 860;
const CAPTAIN_PANICS = 2105;
/** From the throw to where the light begins to fall, and from there to black: the scene below is there then, eight ticks after the throw. */
const THROW_TICKS = 6;
const DARK_TICKS = 2;
const CAULDRON = { x: 3031, y: 3507, level: 0 };
const HOLE = { x: 3031, y: 3507, level: 1 };
const STROLLS = 5;
const VANTAGE = { x: 3017, y: 3497 };
const RUINED_POTION = 'rs:jingle_5';
/** The song "silence" (147 in the 435's archive 6, by its name's hash): the area's music stops under the jingle. */
const SILENCE = 'rs:song_147';
/** The tick the cauldron turns: the "My potion!" beat. */
const RUINS = 27;
/** How long the scene stands after the cat's last word (RVpmQL_ZljY, 7:41.9 to 7:43.9). */
const STAYS_TICKS = 3;

/** The throw, where the player stands at the hole. */
export const cabbageThrow = (at: { x: number; y: number; level: number }): Cutscene =>
    Cutscene.parse({
        id: 'black_knights_fortress_cabbage_throw',
        stage: 'shared',
        player: { at },
        fade: false,
        steps: [
            { at: 0, minimap: 'black' },
            { at: 0, tabs: 'hidden' },
            { at: 0, actor: 'player', anim: THROWING, gfx: { id: CABBAGE_THROWN, height: 96 } },
            {
                at: 0,
                projectile: {
                    from: 'player',
                    to: HOLE,
                    gfx: CABBAGE_TRAVEL,
                    startHeight: 32,
                    endHeight: 0,
                    delay: 96,
                    duration: 196,
                    slope: 55,
                    offset: 60,
                },
            },
            { at: 0, sound: { id: soundId('rs:sound/bk_throw_cabbage') } },
        ],
        length: THROW_TICKS,
        end: 'stay',
    });

/** The scene below, on a private copy of the fortress. */
export const cabbageScene = (): Cutscene =>
    Cutscene.parse({
        id: 'black_knights_fortress_cabbage',
        darkAfter: DARK_TICKS,
        // The ground floor alone: the films look down into the witch's room from above, with nothing of the tower over it (RVpmQL_ZljY,
        // 7:18 to 7:40; vNPISjaWfvQ, 23 November 2007). How far the game's copy reaches they do not show, so this one goes on past their view
        stage: { around: CAULDRON, radiusChunks: 2, cut: 1 },
        player: { at: VANTAGE },
        actors: {
            // Both stroll about the room meanwhile: up to five tiles in TSPS's notes of a recording, and on film (vNPISjaWfvQ, 2:21 to 2:31)
            witch: { npc: WITCH, at: { x: 3030, y: 3509 }, strolls: STROLLS },
            captain: { npc: CAPTAIN, at: { x: 3028, y: 3509 }, strolls: STROLLS },
            cat: { npc: BLACK_CAT, at: { x: 3027, y: 3507 } },
        },
        steps: [
            { at: 0, minimap: 'black' },
            { at: 0, tabs: 'hidden' },
            // Still on its way to black, and then black for six ticks in all (RVpmQL_ZljY, 7:15.2 to 7:18.6)
            { at: 0, fade: 'out' },
            { at: 0, actor: 'player', face: 'witch' },
            { at: 0, song: SILENCE },
            { at: 0, jingle: RUINED_POTION },
            {
                at: 2,
                camera: {
                    moveTo: { x: 3035, y: 3499, height: 1500 },
                    lookAt: { x: 3032, y: 3505, height: 300 },
                    speed: { base: 100, scale: 100 },
                },
            },
            { at: 6, fade: 'in' },
            {
                at: 16,
                dialogue: [{ who: 'npc', npc: WITCH, emote: Mood.neutral, text: `Where has Greldo got to with that magic cabbage!` }],
            },
            { at: 18, sound: { id: soundId('rs:sound/bk_cabbage_hit') } },
            {
                at: 21,
                dialogue: [
                    { who: 'npc', npc: CAPTAIN, emote: Mood.quiz, text: `What's that noise?` },
                    {
                        who: 'npc',
                        npc: WITCH,
                        emote: Mood.neutral,
                        text: `Hopefully Greldo with the cabbage... yes, look here it co....NOOOOOoooo!`,
                    },
                ],
            },
            {
                at: 22,
                projectile: {
                    from: { x: 3032, y: 3507 },
                    to: CAULDRON,
                    gfx: CABBAGE_TRAVEL,
                    startHeight: 125,
                    endHeight: 12,
                    delay: 0,
                    duration: 100,
                    slope: 192,
                    offset: 128,
                },
            },
            { at: 22, spotAnim: { id: CAULDRON_BUBBLING, at: CAULDRON, delay: 100 } },
            { at: 22, sound: { id: soundId('rs:sound/bk_cabbage_land'), delay: 12 } },
            // The cauldron boils over 2.75 seconds after the cabbage is heard to land, on two films (13BEI71pCgw, 24 February 2013,
            // 4:15.0; RVpmQL_ZljY 7:37.6), and the cat makes no sound on either; OSRS has these the other way about
            { at: RUINS, sound: { id: soundId('rs:sound/bk_cauldron_bubbles') } },
            { at: RUINS, dialogue: [{ who: 'npc', npc: WITCH, emote: Mood.shock, text: `My potion!` }] },
            { at: RUINS, actor: 'witch', anim: WITCH_CRIES },
            { at: RUINS + 1, dialogue: [{ who: 'npc', npc: CAPTAIN, emote: Mood.scared, text: `Oh boy, this doesn't look good!` }] },
            { at: RUINS + 1, actor: 'captain', anim: CAPTAIN_PANICS },
            { at: RUINS + 1, dialogue: [{ who: 'npc', npc: BLACK_CAT, emote: Mood.neutral, text: `Meow!` }] },
        ],
        length: RUINS + 1 + STAYS_TICKS,
        end: 'return',
    });

/** The transcript's line for any item on the hole, or a cabbage before the player knows the plan. */
const whyWouldI = (player: Player): Promise<boolean> =>
    dialogue([player], [player => [Mood.confused, `Why exactly would I want to do that?`]]);

/**
 * An item on the hole. Once the player knows the plan, an ordinary cabbage goes down it in the cutscene and spoils
 * the potion, and the Draynor Manor cabbage the witch wants is refused; anything else, or any time else, the player
 * sees no reason to.
 */
export const useOnHole: itemOnObjectActionHandler = async ({ player, item }) => {
    const cabbage = item.itemId === gameId(CABBAGE);
    const draynorCabbage = item.itemId === gameId(DRAYNOR_CABBAGE);
    if (stageOf(player) !== Stage.heardPlan || (!cabbage && !draynorCabbage)) {
        await whyWouldI(player);
        return;
    }
    if (draynorCabbage) {
        await dialogue(
            [player],
            [
                text => `This is the wrong sort of cabbage!`,
                player => [Mood.confused, `I'm not supposed to be HELPING the witch you know...`],
            ],
        );
        return;
    }
    const at = { x: player.position.x, y: player.position.y, level: player.position.level };
    const ruining = (tick: number): void => {
        if (tick === RUINS) {
            setVarbit(player, CAULDRON_VARBIT, CAULDRON_SABOTAGED);
        }
    };
    const outcome = await playCutscenes(player, [
        { cutscene: cabbageThrow(at) },
        { cutscene: cabbageScene(), options: { onTick: ruining } },
    ]);
    const slot = player.inventory.findIndex(gameId(CABBAGE));
    if (outcome !== 'finished' || slot === -1) {
        // Cut short: the cauldron is as the player's progress has it
        player.sendQuestVarps(QUEST_ID);
        return;
    }
    // 2009scape takes the cabbage and moves the quest on with the player's line
    player.removeItem(slot);
    setStage(player, Stage.sabotaged);
    await dialogue(
        [player],
        [
            player => [
                Mood.happy,
                `Looks like my work here is done. Seems like that's successfully sabotaged their little secret weapon plan.`,
            ],
        ],
    );
};
