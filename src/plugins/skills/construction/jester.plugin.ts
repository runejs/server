import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { emotes } from '@plugins/buttons/player-emotes.plugin';
import { isFree } from '@plugins/combat/core/squares';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { type Home, homeOf } from './home';
import { endGame, offerPrize } from './prizes';
import { piecesOf } from './rooms';
import { watchHouses } from './visits';

/**
 * Mimic-the-jester in a games room: "the first player to copy 10 emotes correctly will be declared the winner" (Jagex's manual, article 2565, 28 August
 * 2006). His coming and going, what he says and does and when are recorded (OSRS, rsprox 2742 and 75: an emote every ten ticks, any of the 22 everybody has,
 * the same one twice running too). That one must be within three tiles of him and see him is the OSRS wiki's.
 */
const BOX = piecesOf('games_room', 'game').find(({ key }) => key === 'jester')!.objects[0];
const OPEN_BOX = 13391;
const JESTER = 'rs:jacky_jester';
/** poh_jester_appear, and pop2 as his box shuts, where he stood */
const APPEARS = 952;
const POPS = 2215;
const HEARD = 5;
/** poh_jester_elevate, for the box; jester_jumps_out, for him. */
const ELEVATES = 3588;
const JUMPS_OUT = 3592;
/** poh_jester_box_opens */
const BOX_OPENS = { id: 610, height: 128 };
const BOW = { id: 858, delay: 15 };
/** Ticks from the click. */
const When = { OPENS: 3, PUFF: 5, COMES: 7, BOWS: 10, PLAY: 12, COPY: 14, FIRST: 20 };
const EVERY_TICKS = 10;
const GOES_TICKS = 2;
const NEAR = 3;
const TO_WIN = 10;

/** The emotes nobody has to earn, by their buttons. */
const COMMON = Object.entries(emotes)
    .filter(([, { unlockable, animationId, name }]) => !unlockable && animationId > 0 && name !== 'SKILLCAPE')
    .map(([button, { animationId }]) => ({ button: Number(button), animationId }));

interface Show {
    box: LandscapeObject;
    jester?: Npc;
    /** What he does now, for the others to do, and who has done something since he did. */
    emote?: number;
    judged: Set<Player>;
    scores: Map<Player, number>;
}
const shows = new WeakMap<Home, Show>();

const shutBox = (home: Home, { box }: Show): void => {
    const [room, spot] = [home.roomOf(box), home.spotAt(box)];
    if (room && spot) {
        home.showSpot(room, spot);
    }
};
const packAway = (home: Home): Show | undefined => {
    const show = shows.get(home);
    if (show) {
        shows.delete(home);
        show.jester?.despawn();
        endGame(home, 'jester');
    }
    return show;
};
watchHouses({
    anew: owner => {
        const home = homeOf(owner);
        if (home) {
            packAway(home);
        }
    },
    ownerOut: packAway,
});

/** He says his last, bows, and is back in his box. */
const goes = async (home: Home, show: Show, last: string): Promise<void> => {
    shows.delete(home);
    show.jester?.say(last);
    show.jester?.playAnimation(BOW);
    await schedule(GOES_TICKS);
    const stood = show.jester?.position;
    show.jester?.despawn();
    if (!shows.has(home)) {
        shutBox(home, show);
        if (stood) {
            activeWorld.playLocationSound(stood, home.instance.instanceId, POPS, 1, HEARD);
        }
    }
};

const besideBox = (player: Player, { x, y, level }: LandscapeObject): Position => {
    const around = Array.from({ length: 16 }, (_, i) => new Position(x - 1 + (i % 4), y - 1 + Math.floor(i / 4), level));
    return around.find(tile => isFree(player, tile)) ?? player.position.copy();
};

const perform = async (player: Player, home: Home, show: Show): Promise<void> => {
    const { box } = show;
    const { instance } = home;
    const isOn = (): boolean => shows.get(home) === show;
    let passed = 0;
    /** Waits until so many ticks after the click, and says whether the show still goes on. */
    const at = async (ticks: number): Promise<boolean> => {
        await schedule(ticks - passed);
        passed = ticks;
        return isOn();
    };
    const corner = new Position(box.x, box.y, box.level);
    player.sendMessage('You summon a jester.');
    activeWorld.playLocationSound(corner, instance.instanceId, APPEARS, 1, HEARD);
    instance.animateGameObject(box, ELEVATES);
    if (!(await at(When.OPENS))) {
        return;
    }
    const standing = home.standingOn(box);
    if (standing) {
        home.swap(standing, OPEN_BOX);
    }
    if (!(await at(When.PUFF))) {
        return;
    }
    const stands = besideBox(player, box);
    instance.playGraphic(stands, BOX_OPENS.id, BOX_OPENS.height);
    if (!(await at(When.COMES))) {
        return;
    }
    const jester = await activeWorld.spawnNpc(JESTER, stands, 'SOUTH', 0, instance, { respawn: false });
    show.jester = jester;
    jester.playAnimation(JUMPS_OUT);
    if (await at(When.BOWS)) {
        jester.playAnimation(BOW);
    }
    if (await at(When.PLAY)) {
        jester.say("Let's play a game!");
    }
    if (await at(When.COPY)) {
        jester.say('Everyone copy me!');
    }
    for (let next = When.FIRST; await at(next); next += EVERY_TICKS) {
        show.emote = COMMON[randomBetween(0, COMMON.length - 1)].animationId;
        show.judged.clear();
        jester.playAnimation(show.emote);
    }
};

const activate: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    if (home.building) {
        player.sendMessage('You cannot summon the jester while in building mode.');
        return;
    }
    const now = shows.get(home);
    if (now) {
        await enough(player, home, now);
        return;
    }
    const show: Show = { box: object, judged: new Set(), scores: new Map() };
    shows.set(home, show);
    await offerPrize(player, home, 'jester');
    if (shows.get(home) !== show || homeOf(player) !== home) {
        packAway(home);
        return;
    }
    // For as long as he stays; the click is done
    void perform(player, home, show);
};

const enough = async (player: Player, home: Home, show: Show): Promise<void> => {
    const { jester } = show;
    if (!jester) {
        return;
    }
    let yes = false;
    await dialogue(
        [player, { npc: jester, key: 'jester' }],
        [jester => [Mood.neutral, 'Have you had enough fun for now?'], options => ['Yes', [execute(() => (yes = true))], 'No', []]],
    );
    if (yes && shows.get(home) === show) {
        endGame(home, 'jester');
        await goes(home, show, 'Goodbye!');
    }
};

const banish: npcInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    const show = home && shows.get(home);
    if (home && show) {
        await enough(player, home, show);
    }
};

/** Somebody's own emote, held to his: one to each of his. */
const copied: buttonActionHandler = async ({ player, buttonId }) => {
    const home = homeOf(player);
    const show = home && shows.get(home);
    if (!home || !show?.jester || show.emote === undefined || show.judged.has(player)) {
        return;
    }
    const { position } = show.jester;
    const { x, y, level } = player.position;
    const near = level === position.level && Math.abs(x - position.x) <= NEAR && Math.abs(y - position.y) <= NEAR;
    if (!near || !hasLineOfSight(player.position, position, 1, 1, player.instance)) {
        return;
    }
    show.judged.add(player);
    if (emotes[buttonId].animationId !== show.emote) {
        player.sendMessage('You got it wrong.');
        player.music.jingle('game_lose');
        return;
    }
    const score = (show.scores.get(player) ?? 0) + 1;
    show.scores.set(player, score);
    player.sendMessage(`You got it right! Your score: ${score}`);
    if (score === TO_WIN) {
        player.sendMessage('You win!');
        player.music.jingle('game_win');
        endGame(home, 'jester', player);
        await goes(home, show, `${player.displayName} is the winner!`);
    }
};

export default {
    pluginId: 'rs:house_jester',
    hooks: [
        { type: 'object_interaction', objectIds: [BOX, `rs:object/${OPEN_BOX}`], options: 'activate', walkTo: true, handler: activate },
        { type: 'npc_interaction', npcs: JESTER, options: 'banish', walkTo: true, handler: banish },
        // Before the emote itself, whose own hook comes after it
        {
            type: 'button',
            widgetId: widgets.emotesTab,
            buttonIds: COMMON.map(({ button }) => button),
            handler: copied,
            priority: 10,
            multi: true,
        },
    ],
} satisfies ContentPlugin;
