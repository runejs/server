import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { addRandomEvent } from './core/events';
import { oneOf } from './core/rewards';
import { type Stay, awaited, roomEvent, stayIn, things } from './core/rooms';
import { SMOKE_SOUND, puffOfSmoke } from './core/smoke';

/**
 * The Mysterious Old Man's pinball table, with the player for a ball: ten posts to tag, always the one with the flashing rings. A wrong
 * one puts the score back to nothing, and so does trying to leave, when the trolls Flippa and Tilt knock the player back among the posts
 * (Jagex's article, 2 November 2006), which hurts a little (the RuneScape wiki, 12 January 2007).
 *
 * The table, the trolls, the ticks from tag to tag, each post's sound and the words at the end are recorded in OSRS (1098); the trolls'
 * swings are the cache's (pinball_troll_lft and _rht), and the gems and their odds the OSRS wiki's, noted as the RuneScape wiki has them.
 *
 * What the old man says there, the score and what is said of a wrong post are on a film of 26 December 2006 (DT9S5P2wWbc).
 *
 * UNVERIFIED (MR-70): what the old man says as he comes, which is his word before the maze; what Tilt and Flippa say to one who asks what
 * to do; and how much they hurt.
 */
const KEY = 'pinball';
const OLD_MAN = 'rs:mysterious_old_man';
const TILT = 'rs:tilt';
const FLIPPA = 'rs:flippa';
const TAGS_WANTED = 10;

const WINDOW = 263;
const SCORE = 1;

const post = (objectId: number, x: number, y: number, orientation: number, sound: number) => ({
    object: { objectId, x, y, level: 0, type: 10, orientation } satisfies LandscapeObject,
    sound: `rs:sound/pinball_pillar${sound}`,
});
/** From the west round by the north to the east. */
const POSTS = [
    post(15001, 1967, 5046, 1, 1),
    post(15003, 1969, 5049, 2, 2),
    post(15005, 1972, 5050, 2, 3),
    post(15007, 1975, 5049, 2, 4),
    post(15009, 1977, 5046, 1, 5),
];
const Seq = { FLASHES: 4005, STILL: 4006, TAGS: 832, FLIES_BACK: 1157, TILT_SWINGS: 4008, FLIPPA_SWINGS: 4007 };
const NEXT_POST_TICKS = 2;

/**
 * The camera is not the player's while they play: every ten ticks it is somewhere else about the table, looking at the middle of it from
 * ten tiles off, and glides on from there ("the angle of the camera shifts automatically during the course of the minigame", the
 * RuneScape wiki, 12 January 2007; Old School took it out on 8 November 2018, so no recording has it).
 *
 * Measured on the film of 26 December 2006, on fourteen stills four seconds apart, by where the five posts stand on each: all of them look
 * at the tile the player lands on, to a tenth of a tile; which of them follow on each other and which don't leaves ten ticks and nothing
 * else; and each glide begins on the middle of a tile and goes a unit a client cycle along each axis.
 *
 * UNVERIFIED (MR-70): that which comes next is left to chance, and that these six are all but one or two there are; the heights, to some
 * fifteen units. The same film at more stills a second would settle it.
 */
const CAMERA_MOVES_TICKS = 10;
const CAMERA_HEIGHT = 1080;
const MIDDLE_HEIGHT = 80;
const GLIDES: { from: [x: number, y: number]; towards: [x: number, y: number] }[] = [
    { from: [1965, 5038], towards: [1968, 5037] },
    { from: [1974, 5037], towards: [1977, 5040] },
    { from: [1980, 5054], towards: [1983, 5051] },
    { from: [1962, 5041], towards: [1965, 5038] },
    { from: [1961, 5044], towards: [1961, 5041] },
    { from: [1961, 5046], towards: [1961, 5043] },
];
const AT_ONCE: CameraSpeed = { base: 100, scale: 100 };
const A_UNIT_A_CYCLE: CameraSpeed = { base: 1, scale: 0 };

const START = new Position(1972, 5046, 0);
const BESIDE_START = new Position(1973, 5046, 0);
const BEFORE_THE_TROLLS = new Position(1972, 5043, 0);
const SOUTH = 2;
const FLIGHT_CYCLES = 45;
const HURTS = 2;

const GEMS = [
    { item: 'rs:sapphire:noted', amount: 5, called: 'five sapphires', weight: 3 },
    { item: 'rs:emerald:noted', amount: 5, called: 'five emeralds', weight: 3 },
    { item: 'rs:ruby:noted', amount: 5, called: 'five rubies', weight: 3 },
    { item: 'rs:diamond:noted', amount: 2, called: 'two diamonds', weight: 1 },
].flatMap(({ weight, ...gems }) => Array.from({ length: weight }, () => gems));

interface Game {
    score: number;
    /** The post that flashes; none between two, and none once they have won. */
    flashing: number | undefined;
    /** They are at a post, or in the air. */
    busy: boolean;
}
const games = new WeakMap<Stay, Game>();
const gameOf = (player: Player): Game | undefined => {
    const stay = stayIn(player, KEY);
    return stay && games.get(stay);
};

const showsScore = (player: Player, { score }: Game): void => player.outgoingPackets.updateWidgetString(WINDOW, SCORE, `Score : ${score}`);

const setPost = (player: Player, place: number, flashes: boolean): void => {
    const { object, sound } = POSTS[place];
    player.instance.animateGameObject(object, flashes ? Seq.FLASHES : Seq.STILL);
    player.playSound(sound);
};

/** Any but the last. */
const lightsAnother = (player: Player, game: Game, last?: number): void => {
    const others = POSTS.map((_, place) => place).filter(place => place !== last);
    game.flashing = others[Math.floor(random() * others.length)];
    setPost(player, game.flashing, true);
};

const hasWon = ({ score }: Game): boolean => score === TAGS_WANTED;

/** The camera goes about the table until they have won; it is theirs again with the tenth post. */
const swingsAbout = async (stay: Stay, game: Game): Promise<void> => {
    const { camera } = stay.player;
    let last: (typeof GLIDES)[number] | undefined;
    while (!hasWon(game)) {
        const glide = oneOf(GLIDES.filter(each => each !== last));
        last = glide;
        const at = ([x, y]: [x: number, y: number]) => ({ x, y, height: CAMERA_HEIGHT });
        camera.moveTo(at(glide.from), AT_ONCE);
        camera.lookAt({ x: START.x, y: START.y, height: MIDDLE_HEIGHT }, AT_ONCE);
        camera.moveTo(at(glide.towards), A_UNIT_A_CYCLE);
        await stay.ticks(CAMERA_MOVES_TICKS);
    }
};

const talks = (player: Player, npc: string, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'troll' }], tree);

const leaves = awaited<void>();

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: OLD_MAN, says: player => `Aha, you'll do ${player.displayName}!` },
        lands: START,
        // As in the maze and at the mime's, his other two
        beginsAfter: 0,
        bounds: { x: 1965, y: 5037, w: 16, h: 15, level: 0 },
        cast: [
            { npc: TILT, at: new Position(1971, 5041, 0), face: 'NORTH' },
            { npc: FLIPPA, at: new Position(1973, 5041, 0), face: 'NORTH' },
        ],
        plays: async stay => {
            const { player } = stay;
            const { interfaceState, outgoingPackets } = player;
            const game: Game = { score: 0, flashing: undefined, busy: false };
            games.set(stay, game);
            try {
                outgoingPackets.setMinimapState(MinimapState.BLACK);
                interfaceState.openScreenOverlayWidget(WINDOW);
                showsScore(player, game);
                // The posts are not there for the player's client before the tick after the landing
                stay.ticks(1).then(
                    () => lightsAnother(player, game),
                    () => undefined,
                );
                // He stands beside them as he explains it, and goes when he has (the film, 0:00 to 0:14)
                const explains = stay.adds(OLD_MAN, BESIDE_START, 'WEST');
                void dialogue(
                    [player, { npc: OLD_MAN, key: 'man' }],
                    [
                        man => [
                            Mood.happy,
                            'The rules of the game are quite simple. You have to score 10 points by tagging the flashing pillars.',
                        ],
                        man => [
                            Mood.neutral,
                            "Don't tag the ones that do not have rings around the base, as that will reset your points, and don't try and get past those trolls until you are done!",
                        ],
                        player => [Mood.shock, 'Wait!'],
                        man => [Mood.happy, 'See you later!'],
                    ],
                )
                    .then(() => explains)
                    .then(man => {
                        if (man.exists) {
                            puffOfSmoke(man.instance, man.position);
                            player.playSound(SMOKE_SOUND.comes);
                            man.despawn();
                        }
                        return swingsAbout(stay, game);
                    })
                    // It ends with the stay
                    .catch(() => undefined);
                await leaves.next(stay);
            } finally {
                player.camera.reset();
                interfaceState.closeScreenOverlayWidget(WINDOW);
                outgoingPackets.setMinimapState(MinimapState.NORMAL);
            }
            const { item, amount, called } = oneOf(GEMS);
            return back => {
                back.sendMessage(`You were awarded ${called}!`);
                things({ itemId: gameId(item), amount })(back);
            };
        },
    }),
);

const tags: objectInteractionActionHandler = async ({ player, object }) => {
    const game = gameOf(player);
    if (!game || game.busy || game.flashing === undefined) {
        return;
    }
    const tagged = POSTS.findIndex(({ object: { objectId } }) => objectId === object.objectId);
    game.busy = true;
    player.playAnimation(Seq.TAGS);
    try {
        await player.delayManager.applyDelay(NEXT_POST_TICKS);
    } catch {
        return;
    } finally {
        game.busy = false;
    }
    const last = game.flashing;
    setPost(player, last, false);
    game.score = tagged === last ? game.score + 1 : 0;
    if (tagged !== last) {
        player.sendMessage('Wrong! Your score has been reset.');
    }
    showsScore(player, game);
    if (hasWon(game)) {
        game.flashing = undefined;
        player.camera.reset();
        player.sendMessage('Congratulations, you have won!');
        player.sendMessage('You may now leave the game area.');
        return;
    }
    lightsAnother(player, game, last);
};

/** Before the trolls, who have them back among the posts. It hurts, but never to death. */
const knockedBack = async (stay: Stay, game: Game): Promise<void> => {
    const { player } = stay;
    game.busy = true;
    try {
        player.jumpTo(BEFORE_THE_TROLLS.copy());
        await player.delayManager.applyDelay(1);
        const [tilt, flippa] = stay.cast;
        tilt.playAnimation(Seq.TILT_SWINGS);
        flippa.playAnimation(Seq.FLIPPA_SWINGS);
        // UNVERIFIED (MT-64), heard in no recording and on no film: troll_pinball by Jagex's name for the sound alone.
        player.playSound('rs:sound/troll_pinball');
        player.playAnimation(Seq.FLIES_BACK);
        player.exactMove(START.copy(), FLIGHT_CYCLES, SOUTH);
        dealDamage(player, { damage: Math.min(HURTS, hitpointsOf(player) - 1) });
        game.score = 0;
        showsScore(player, game);
        await player.delayManager.applyDelay(2);
    } catch {
        // They are out of it
    } finally {
        game.busy = false;
    }
};

const goesOut: objectInteractionActionHandler = async ({ player }) => {
    const stay = stayIn(player, KEY);
    const game = gameOf(player);
    if (!stay || !game || game.busy) {
        return;
    }
    if (hasWon(game)) {
        leaves.does(player, KEY, undefined);
    } else {
        await knockedBack(stay, game);
    }
};

const talksToTroll = (player: Player, troll: string): void => {
    const game = gameOf(player);
    if (game) {
        void talks(
            player,
            troll,
            hasWon(game)
                ? [
                      player => [Mood.quiz, "So...I'm free to go now, right?"],
                      troll => [Mood.neutral, 'Yer, get going. We get break now.'],
                      player => [Mood.neutral, 'Ok. Err...have a nice break.'],
                  ]
                : [
                      player => [Mood.quiz, 'Err...what am I supposed to do here again?'],
                      troll => [Mood.neutral, 'You gotta poke dem pillars.'],
                      player => [Mood.quiz, 'What? All of them?'],
                      troll => [Mood.neutral, "No, no. If you poke dem ones dat don't have a dem flashin' rings, den dats bad."],
                      player => [Mood.quiz, 'So I have to poke the pillars that are flashing?'],
                      troll => [Mood.neutral, 'Yer. You do dat ten times, you get prize.'],
                  ],
        );
    }
};

export default {
    pluginId: 'rs:random_event_pinball',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: POSTS.map(({ object }) => `rs:object/${object.objectId}` as const),
            options: 'tag',
            walkTo: true,
            handler: tags,
        },
        { type: 'object_interaction', objectIds: 'rs:object/15010', options: 'exit', walkTo: true, handler: goesOut },
        ...[TILT, FLIPPA].map(npcs => ({
            type: 'npc_interaction' as const,
            npcs,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: ({ player }: { player: Player }) => talksToTroll(player, npcs),
        })),
    ],
} satisfies ContentPlugin;
