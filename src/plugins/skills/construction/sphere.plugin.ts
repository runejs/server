import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { castAnimationFor } from '@plugins/combat/core/attack-styles';
import { fireProjectile, flightCycles, spellProfile } from '@plugins/combat/core/projectiles';
import { withinReach } from '@plugins/combat/core/reach';
import { playFightSound } from '@plugins/combat/core/sounds';
import { type SpellAnswer, answerSpells } from '@plugins/combat/core/spell-targets';
import { type CombatSpell, canCast, consumeRunes } from '@plugins/combat/core/spells';
import type { LandscapeObject } from '@runejs/filestore';
import { type Home, homeOf } from './home';
import { endGame, offerPrize } from './prizes';
import { piecesOf } from './rooms';
import { Sphere, pushOf } from './sphere';
import { Turns } from './turns';
import { watchHouses } from './visits';

/**
 * The elemental balances of a games room: a sphere that is brought to white by spells of its four elements, "the player who casts the spell that puts it in
 * perfect balance" having won (the game book). How it opens and shuts, how far off it starts, what the spells do and when, and what is said are recorded
 * (OSRS, rsprox 2746).
 *
 * UNVERIFIED (MF-159): how far off the middle one starts, between the other two, which are recorded; that one spell in ten splashes for everybody (3 of 30
 * did, at Magic 99); and how two take turns ("you must cast in turns", Jagex's manual, article 2565, 28 August 2006), which is hangman's way here.
 */
/** Each balance's object, by its first NPC, the white one, and how far off either axis it starts at most. */
const KINDS = piecesOf('games_room', 'balance').map(({ objects }, size) => ({
    object: objects[0],
    white: 4021 + size * 25,
    startsOff: [2, 4, 6][size],
}));
const LOOKS = 25;
const keyOf = (id: number): string => (id === 4021 ? 'rs:elemental_balance' : `rs:elemental_balance:${id}`);
const SPHERES = KINDS.flatMap(({ white }) => Array.from({ length: LOOKS }, (_, look) => keyOf(white + look)));
/** "Nothing", which one can walk on: in the piece's place while the sphere is up. */
const NOTHING_THERE = 13721;
/** elemental_orb_opens and elemental_orb_closes */
const OPENS = 3583;
const CLOSES = 3585;
/** poh_sphere_powerup, poh_sphere_balanced and poh_sphere_powerdown */
const Sound = { UP: 975, BALANCED: 973, DOWN: 974 };
const HEARD = 5;
const SHUTS_TICKS = 3;

const SPELL_RANGE = 10;
const CAST = { animation: 711, height: 92 };
const SPLASH = 85;
const IMPACT_HEIGHT = 124;
const SPLASHES = 0.1;
const SHIFT_TICKS = 2;

interface Game {
    sphere: Sphere;
    npc: Npc;
    white: number;
    piece: LandscapeObject;
    turns: Turns;
}
const games = new WeakMap<Home, Game>();

const heard = ({ position, instance }: Npc, sound: number): void =>
    activeWorld.playLocationSound(position, instance.instanceId, sound, 1, HEARD);

const packAway = (home: Home): void => {
    const game = games.get(home);
    if (game) {
        games.delete(home);
        game.npc.despawn();
        endGame(home, 'magical_balance');
    }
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

const shut = async (home: Home, { npc, piece }: Game): Promise<void> => {
    games.delete(home);
    npc.playAnimation(CLOSES);
    heard(npc, Sound.DOWN);
    await schedule(SHUTS_TICKS);
    npc.despawn();
    const [room, spot] = [home.roomOf(piece), home.spotAt(piece)];
    if (room && spot && !games.has(home)) {
        home.showSpot(room, spot);
    }
};

/** Off by this much at most, either way, and not on both axes nothing. */
const unbalanced = (most: number): Sphere => {
    while (true) {
        const sphere = new Sphere({ fire: randomBetween(-most, most), earth: randomBetween(-most, most) });
        if (!sphere.balanced) {
            return sphere;
        }
    }
};

const activate: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    if (home.building) {
        player.sendMessage('You cannot set up an elemental balance while in building mode.');
        return;
    }
    await offerPrize(player, home, 'magical_balance');
    if (games.has(home) || homeOf(player) !== home || home.building) {
        return;
    }
    const { white, startsOff } = KINDS.find(kind => kind.object === object.objectId)!;
    const sphere = unbalanced(startsOff);
    const at = new Position(object.x, object.y, object.level);
    const npc = await activeWorld.spawnNpc(keyOf(white + sphere.look), at, 'SOUTH', 0, home.instance, { respawn: false });
    if (games.has(home)) {
        npc.despawn();
        return;
    }
    home.swap(object, NOTHING_THERE);
    games.set(home, { sphere, npc, white, piece: object, turns: new Turns() });
    npc.playAnimation(OPENS);
    heard(npc, Sound.UP);
};

const release = async (player: Player, home: Home, game: Game, spell: CombatSpell): Promise<void> => {
    const { npc, sphere, white, turns } = game;
    const push = pushOf(spell.key)!;
    if (games.get(home) !== game || !canCast(player, spell)) {
        return;
    }
    turns.goes(player);
    consumeRunes(player, spell);
    player.skills.addExp('magic', spell.experience);
    player.playAnimation(castAnimationFor(player, spell.animation ?? CAST.animation));
    if (spell.graphics.cast !== undefined) {
        player.playGraphics({ id: spell.graphics.cast, delay: 0, height: CAST.height });
    }
    playFightSound([player], spell.sounds?.cast);
    const distance = Math.max(Math.abs(npc.position.x - player.position.x), Math.abs(npc.position.y - player.position.y));
    const profile = spellProfile(spell.key);
    const lands = flightCycles(profile, distance);
    fireProjectile(player, npc, spell.graphics.projectile!, distance, profile);
    const splashes = random() < SPLASHES;
    npc.playGraphics({ id: splashes ? SPLASH : spell.graphics.impact, delay: lands, height: IMPACT_HEIGHT });
    playFightSound([player], splashes ? spell.sounds?.fail : spell.sounds?.hit, lands);
    if (splashes) {
        return;
    }
    await schedule(SHIFT_TICKS);
    if (games.get(home) !== game) {
        return;
    }
    sphere.push(push.element, push.steps);
    npc.changeType(keyOf(white + sphere.look));
    if (sphere.balanced) {
        player.sendMessage('You have put the sphere in perfect balance!');
        heard(npc, Sound.BALANCED);
        endGame(home, 'magical_balance', player);
        await shut(home, game);
    }
};

const cast: SpellAnswer = (player, npc, spell) => {
    const home = homeOf(player);
    const game = home && games.get(home);
    if (!home || game?.npc !== npc || !canCast(player, spell)) {
        return;
    }
    if (!pushOf(spell.key)) {
        // UNVERIFIED (MF-159): ours; nobody is recorded trying
        player.sendMessage('Only the spells of the four elements do anything to the sphere.');
        return;
    }
    if (!game.turns.mayGo(player)) {
        return;
    }
    player.interact({
        target: { kind: 'actor', actor: npc },
        arriveDelay: false,
        reach: () => withinReach(player, npc, SPELL_RANGE),
        run: () => release(player, home, game, spell),
    });
};
answerSpells(SPHERES, cast);

const banish: npcInteractionActionHandler = async ({ player, npc }) => {
    const home = homeOf(player);
    const game = home && games.get(home);
    if (!home || game?.npc !== npc) {
        return;
    }
    let yes = false;
    await dialogue([player], [options => titled('Banish the sphere?', ['Yes', [execute(() => (yes = true))], 'No', []])]);
    if (yes && games.get(home) === game) {
        endGame(home, 'magical_balance');
        await shut(home, game);
    }
};

export default {
    pluginId: 'rs:house_elemental_balance',
    hooks: [
        { type: 'object_interaction', objectIds: KINDS.map(({ object }) => object), options: 'activate', walkTo: true, handler: activate },
        { type: 'npc_interaction', npcs: SPHERES, options: 'banish', walkTo: true, handler: banish },
    ],
} satisfies ContentPlugin;
