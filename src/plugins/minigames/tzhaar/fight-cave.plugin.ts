import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Arena, type ArenaCloseReason, openArena } from '@engine/world/arena';
import type { WorldInstance } from '@engine/world/instances';
import { landingAround } from '@engine/world/map/landing';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { onLogoutAsked, tryLogout } from '@plugins/buttons/logout-asked';
import { hitpointsOf, isDying, stillInTheFight } from '@plugins/combat/core/combat-state';
import { revive } from '@plugins/combat/core/death';
import { turnOn } from '@plugins/combat/core/turn-on';
import { ownerOf } from '@plugins/npcs/followers/followers';
import { comesIn } from './comes-in';
import { DEFEATED } from './defeated';
import { hasFireCape, owe, payDues } from './dues';
import { jalSays } from './mej-jal';
import { FROM_ANYWHERE, JAD, LAST_WAVE, MONSTERS, STARTS, TOKKUL_FOR_ALL, monstersOf, placesOf, tokkulFor } from './waves';

/**
 * The TzHaar Fight Cave (19 September 2005): one player alone against 63 waves, the last of them TzTok-Jad. Jagex's manual, article
 * 1991, 12 September 2006, and OSRS's recordings of it, tick by tick (captures 3276, 83, 1141, 552, and 3889 of an ordinary world):
 * - one runs in from the cave's mouth by oneself, and the first wave comes six ticks after;
 * - each wave after it comes in the tick the last monster of the one before is gone, all its monsters at once, with a jingle ("there
 *   are noises to tell you that you are passing onto the next wave");
 * - the way out is open at any time; dying costs nothing. Outside one lands within two tiles of TzHaar-Mej-Jal, who pays.
 *
 * One who clicks Logout within a wave is told how to keep the run (on film, twice: video lsgh7i6-Erw, 13 September 2006, 1:36 to 4:00;
 * the 435 cache has the flag for it, tzhaar_fightcave_logout). As that wave ends the game tries the logout by itself, and refuses it to
 * one who has just fought; no other wave comes, and a click lets them out. They come back to where they stood, to Mej-Jal's warning
 * and the next wave. A second click within the wave lets them out and costs them the run, as they have been told.
 *
 * UNVERIFIED (TZ-15): that one who loses the connection within a wave, or whose server stops, begins that wave anew. In OSRS it is so
 * since 9 May 2013, and what became of the run before that is on no page we have. A film or a page of 2006 of it would settle it.
 *
 * What lies on the cave's floor is gone when its player goes: "any arrows or runes lost will not be refunded" (Jagex, 1991).
 *
 * UNVERIFIED (TZ-16): that it is so with what they dropped themselves, too, and with a logout between two waves. No film, page or
 * recording has it; one of 2005 to 2007 would settle it.
 *
 * What else it had not in 2006, by the OSRS wiki's dated changes: a wait before going in again (16 May 2013), the "Wave" lines
 * (2014), the clock (2015), a second cape (2013).
 *
 * UNVERIFIED (TZ-4): the first of the three lines up to "paused", which had scrolled off on the film: as later servers remember it, and
 * the line would break just there. And how soon the wave comes after one is back: 1 second after the cave is seen the one time on the
 * film and some 7 the other, "1 or 2 seconds" to the OSRS wiki. A second film before 2007 would settle both.
 */
const MOUTH = 'rs:object/9356';
const WAY_OUT = 'rs:object/9357';
/** The whole cave and nothing else is within its walls. */
const MIDDLE = new Position(2399, 5087, 0);
const REACHES_CHUNKS = 5;
const ENTRANCE = new Position(2413, 5116, 0);
/** Where the run in was still heading when somebody last let it go on, eight ticks and 26 tiles in. */
const RUNS_TO = new Position(2400, 5088, 0);
const FIRST_WAVE_AFTER = 6;
const BACK_AFTER = 3;
const PAID_AFTER_LOGIN = 2;
const OUTSIDE = new Position(2438, 5170, 0);
const LANDS_WITHIN = 2;
/** As a wave is done and the next comes, so not at the first. */
const WAVE_JINGLE = 'rs:jingle_76';
const JINGLE_AGAIN_AFTER = 4;
/** From TzTok-Jad's being gone to standing outside. */
const LEAVES_AFTER_JAD = 3;

export interface CaveRun {
    readonly arena: Arena;
    /** Which of the round's places the first wave begins at. */
    readonly start: number;
    /** The wave being fought; 0 before the first. */
    wave: number;
    /** How many are behind them: as many, once one who is leaving stands in an empty cave. */
    wavesDone: number;
    /** TzTok-Jad is dead. */
    won: boolean;
    /** They asked to log out in this wave: none comes after it. */
    leaving: boolean;
    /** They logged out within it all the same, and were told what that costs. */
    givenUp: boolean;
}

/** What is kept of a run. */
const SAVE_KEY = 'tzhaarFightCave';
interface SavedRun {
    start: number;
    /** The last wave they got through. */
    wave: number;
    /** The one they were in: the same, between two. */
    fighting: number;
    /** Where they stood. */
    x: number;
    y: number;
}

const runs = new WeakMap<Player, CaveRun>();
/** Whose cave a copy is, for what comes into it. */
const owners = new WeakMap<WorldInstance, Player>();

export const caveRunOf = (player: Player): CaveRun | undefined => runs.get(player);

const outside = (): Position => landingAround(OUTSIDE, LANDS_WITHIN, activeWorld.globalInstance);

/** The run's monsters still in the cave; a small Tz-Kek a dead one fell into among them, and not what follows the player. */
const monstersLeft = (run: CaveRun, but: Npc): boolean =>
    activeWorld.npcList.some(npc => npc?.exists && npc !== but && npc.instance === run.arena.instance && !ownerOf(npc));

/**
 * The cape of fire and the TokKul for all the waves. One who has a cape already gets as much TokKul again in its place: 16,064 (the
 * RuneScape wiki of 2006; a second cape came in 2013).
 */
const oweAll = (player: Player): void => {
    const hasOne = hasFireCape(player);
    owe(player, { tokkul: TOKKUL_FOR_ALL * (hasOne ? 2 : 1), cape: !hasOne });
};

/** Notes in the player's own save how far they are, for whatever takes them out of the world. */
const keep = (player: Player, run: CaveRun): void => {
    const { x, y } = player.position;
    player.savedMetadata[SAVE_KEY] = { start: run.start, wave: run.wavesDone, fighting: run.wave, x, y } satisfies SavedRun;
};

const nextWave = async (player: Player, run: CaveRun): Promise<void> => {
    if (!run.arena.open || isDying(player)) {
        return;
    }
    run.wave++;
    keep(player, run);
    const places = placesOf(run.start, run.wave);
    for (const [index, key] of monstersOf(run.wave).entries()) {
        const { x, y } = places[index];
        const npc = await comesIn(key, new Position(x, y, 0), run.arena.instance);
        if (!npc) {
            return;
        }
        turnOn(npc, player, { leash: FROM_ANYWHERE });
    }
    if (run.wave === LAST_WAVE) {
        void jalSays(player, 'jadComes');
    }
};

/** A monster has left the cave: with the last of a wave the next one comes in the same tick. */
const gone = (player: Player, run: CaveRun, npc: Npc): void => {
    if (!run.arena.open || run.won) {
        return;
    }
    if (npc.key === JAD) {
        run.won = true;
        delete player.savedMetadata[SAVE_KEY];
        oweAll(player);
        activeWorld.ticks(LEAVES_AFTER_JAD).then(
            () => run.arena.close(),
            () => undefined,
        );
        return;
    }
    if (monstersLeft(run, npc)) {
        return;
    }
    run.wavesDone = run.wave;
    keep(player, run);
    if (run.leaving) {
        void tryLogout(player);
        return;
    }
    player.music.jingle(WAVE_JINGLE);
    void nextWave(player, run);
};

/** Whatever comes into a cave counts, the small ones a Tz-Kek falls into like those of the wave. */
const comes: npcInitActionHandler = ({ npc }) => {
    const player = owners.get(npc.instance);
    const run = player && runs.get(player);
    if (run) {
        npc.onLeave(() => gone(player, run, npc));
    }
};

/** The run is over, or its player out of the world with it: Mej-Jal has his say, and pays for how far they came. */
const over = (player: Player, run: CaveRun, reason: ArenaCloseReason): void => {
    runs.delete(player);
    const fallen = isDying(player);
    if (reason === 'logout' && !run.won && !run.givenUp && !fallen) {
        keep(player, run);
        return;
    }
    delete player.savedMetadata[SAVE_KEY];
    if (reason === 'logout' && fallen) {
        // The server stops as they die: they are saved whole, or their next login would have them die an ordinary death
        revive(player);
    }
    if (!run.won && !run.givenUp) {
        owe(player, { tokkul: tokkulFor(run.wave) });
    }
    void payDues(player);
    if (reason === 'logout') {
        return;
    }
    if (run.won) {
        // Twice, four ticks apart (OSRS, rsprox 83, 552 and 3276)
        player.music.jingle(WAVE_JINGLE);
        void schedule(JINGLE_AGAIN_AFTER).then(() => {
            if (!player.hasLeft) {
                player.music.jingle(WAVE_JINGLE);
            }
        });
        void jalSays(player, 'impressed');
        return;
    }
    void jalSays(player, run.wavesDone > 0 ? 'wellDone' : 'youTried');
};

/** Opens a cave for the player and begins the run, at its first wave or, one having logged out, after the last they got through. */
const begin = (player: Player, entrance: Position, firstWaveAfter: number, saved?: SavedRun): void => {
    const arena = openArena(player, {
        around: MIDDLE,
        radiusChunks: REACHES_CHUNKS,
        entrance,
        returnTo: outside(),
        sealed: true,
    });
    const run: CaveRun = {
        arena,
        start: saved?.start ?? Math.floor(random() * STARTS),
        wave: saved?.wave ?? 0,
        wavesDone: saved?.wave ?? 0,
        won: false,
        leaving: false,
        givenUp: false,
    };
    runs.set(player, run);
    owners.set(arena.instance, player);
    arena.onClose(reason => over(player, run, reason));
    // The world's clock: the player's own would close Mej-Jal's words, which stay up until one walks (recorded)
    activeWorld.ticks(firstWaveAfter).then(
        () => nextWave(player, run),
        () => undefined,
    );
    void jalSays(player, 'onYourOwn');
};

const enter: objectInteractionActionHandler = ({ player }) => {
    if (runs.has(player)) {
        return;
    }
    begin(player, ENTRANCE, FIRST_WAVE_AFTER);
    // Straight for it, round what stands in the way, and not by the shortest way: in all eleven recorded they are off across at once
    const { walkingQueue } = player;
    walkingQueue.clear();
    walkingQueue.valid = true;
    walkingQueue.add(RUNS_TO.x, RUNS_TO.y);
};

/** Three messages, broken into the chatbox's lines as on the film. */
const PAUSED = [
    'Your logout request has been received. The minigame will be',
    'paused after this wave.',
    '- Clicking logout BEFORE finishing this wave will log you out without',
    'saving your progress.',
    '- Clicking logout AFTER finishing this wave will log you out and save',
    'your progress.',
];

onLogoutAsked('tzhaar-fight-cave', player => {
    const run = runs.get(player);
    if (!run || run.won) {
        return false;
    }
    if (run.leaving) {
        // A second click is a logout like any other, with the run lost if the wave is not over
        run.givenUp = run.wavesDone < run.wave && !stillInTheFight(player);
        return false;
    }
    run.leaving = true;
    player.sendMessage(PAUSED);
    return true;
});

const comesBack: playerInitActionHandler = ({ player }) => {
    void payDues(player, PAID_AFTER_LOGIN);
    const saved = player.savedMetadata[SAVE_KEY] as SavedRun | undefined;
    if (saved && hitpointsOf(player) === 0) {
        // Saved in the middle of dying there, by a server that did not come to stop them: it costs what a death there costs
        delete player.savedMetadata[SAVE_KEY];
        revive(player);
        owe(player, { tokkul: tokkulFor(saved.fighting) });
    } else if (saved) {
        begin(player, new Position(saved.x, saved.y, 0), BACK_AFTER, saved);
    }
};

const diesInIt: playerDeathRulesActionHandler = ({ player, rules }) => {
    if (runs.has(player)) {
        rules.says = DEFEATED;
    }
};

const leave: objectInteractionActionHandler = ({ player }) => {
    runs.get(player)?.arena.close();
};

export default {
    pluginId: 'rs:tzhaar_fight_cave',
    hooks: [
        // Before a death saved halfway is finished: one in the cave costs nothing
        { type: 'player_init', priority: 100, handler: comesBack },
        { type: 'npc_init', npcs: MONSTERS, handler: comes },
        { type: 'player_death_rules', handler: diesInIt },
        { type: 'object_interaction', objectIds: MOUTH, options: 'enter', walkTo: true, handler: enter },
        { type: 'object_interaction', objectIds: WAY_OUT, options: 'enter', walkTo: true, handler: leave },
    ],
} satisfies ContentPlugin;
