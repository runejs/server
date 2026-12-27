import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { forgetAttackers } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { melee } from '@plugins/combat/core/strategies/melee';
import { playerStrategy } from '@plugins/combat/core/strategies/player';
import type { LandscapeObject } from '@runejs/filestore';
import { AttackStone } from './attack-stone';
import { type Home, homeOf } from './home';
import { endGame, offerPrize } from './prizes';
import { piecesOf } from './rooms';
import { Turns } from './turns';
import { watchHouses } from './visits';

/**
 * The attack stones of a games room: set up, a stone of its own stands in the piece's place, to be hit in turns till it shatters. A blow a click, the cracks,
 * the sounds, the lines and the five ticks it lies broken are recorded (OSRS, rsprox 2761), and so is the experience, a fortieth of the damage and none in Hitpoints.
 *
 * UNVERIFIED (MF-159): how two take turns. "You take it in turns to hit your stone" (Jagex's manual, article 2565, 28 August 2006); one player alone is
 * recorded. Ours is hangman's way, with hangman's line. And that a bit of stone flies as often off limestone and marble as off clay: 2 in 104, both off clay.
 */
interface Kind {
    /** What it takes in one style before it shatters. */
    bears: number;
    /** Its first NPC: the broken one, with the 64 cracked ones after it, the first of them whole. */
    broken: number;
    /** poh_clay_hit, poh_limestone_hit, poh_marble_hit */
    sound: number;
}
const KINDS: Record<string, Kind> = {
    clay_attack_stone: { bears: 40, broken: 4096, sound: 940 },
    attack_stone: { bears: 80, broken: 3956, sound: 953 },
    marble_attack_stone: { bears: 120, broken: 4161, sound: 955 },
};
const PIECES = piecesOf('games_room', 'stone');
const kindOf = new Map(PIECES.map(({ key, objects }) => [objects[0], KINDS[key]]));
const keyOf = (id: number): string => (id === 3956 ? 'rs:combat_stone' : `rs:combat_stone:${id}`);
const STONES = Object.values(KINDS).map(({ broken }) => keyOf(broken + 1));
/** poh_setup_stone and poh_stone_shatter; and poh_wrong, for a blow out of turn alone. */
const Sound = { SET_UP: 971, SHATTERS: 977, WRONG: 990 };
const HEARD = 5;
const LIES_TICKS = 5;
const FLIES = 2 / 104;
const EXPERIENCE = 0.025;

interface Game {
    stone: AttackStone;
    kind: Kind;
    npc: Npc;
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
        endGame(home, 'attack_stone');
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

const setUp: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    if (home.building) {
        player.sendMessage('You cannot set up an attack stone while in building mode.');
        return;
    }
    if (games.has(home)) {
        player.sendMessage('The stone is already set up.');
        return;
    }
    await offerPrize(player, home, 'attack_stone');
    if (games.has(home) || homeOf(player) !== home || home.building) {
        return;
    }
    const kind = kindOf.get(object.objectId)!;
    const at = new Position(object.x, object.y, object.level);
    const npc = await activeWorld.spawnNpc(keyOf(kind.broken + 1), at, 'SOUTH', 0, home.instance, { respawn: false });
    if (games.has(home)) {
        npc.despawn();
        return;
    }
    home.instance.despawnGameObject(object);
    games.set(home, { stone: new AttackStone(kind.bears), kind, npc, piece: object, turns: new Turns() });
    player.sendMessage('You activate the stone.');
    heard(npc, Sound.SET_UP);
};

/** One blow a click, and nobody's fight: whoever strikes next is not told that someone else is fighting it. */
const strikeOnce: npcInteractionActionHandler = ({ player, npc }) => {
    const game = games.get(homeOf(player)!);
    if (game?.npc !== npc || game.stone.shattered) {
        return;
    }
    if (!game.turns.mayGo(player)) {
        player.playSound(Sound.WRONG);
        return;
    }
    const strategy = playerStrategy(player);
    if (strategy !== melee) {
        player.sendMessage('You can only use melee attacks on the stone.');
        return;
    }
    startCombat(player, npc, {
        ...strategy,
        perform: async (attacker, target) => {
            await strategy.perform(attacker, target);
            game.turns.goes(player);
            forgetAttackers(target);
            return false;
        },
    });
};

/** What a blow trains, a stance at a time: a fortieth of what it took off. */
const TRAINS: Record<string, SkillName[]> = {
    accurate: ['attack'],
    aggressive: ['strength'],
    defensive: ['defence'],
    controlled: ['attack', 'strength', 'defence'],
};

const struck: combatHitActionHandler = async ({ hit, source, target }) => {
    if (!source || !isPlayer(source) || !isNpc(target)) {
        return;
    }
    const player: Player = source;
    const home = homeOf(player);
    const game = home && games.get(home);
    if (!home || game?.npc !== target || game.stone.shattered) {
        return;
    }
    const { stone, kind, npc, piece } = game;
    // The blow is counted again as it lands
    forgetAttackers(npc);
    heard(npc, kind.sound);
    stone.take(hit.damage, hit.attackType);
    const trained = TRAINS[hit.stance ?? ''] ?? [];
    trained.forEach(skill => player.skills.addExp(skill, (hit.damage * EXPERIENCE) / trained.length));
    if (!stone.shattered) {
        const [crush, stab, slash] = stone.cracks;
        npc.transformInto(keyOf(kind.broken + 1 + crush * 16 + stab * 4 + slash));
        if (hit.damage > 0 && random() < FLIES) {
            player.sendMessage('Fragments of stone hit you in the face!');
            dealDamage(player, { damage: randomBetween(1, 2), atOnce: true });
        }
        return;
    }
    npc.transformInto(keyOf(kind.broken));
    heard(npc, Sound.SHATTERS);
    player.sendMessage('You shatter the stone!');
    // To whoever else is in the house: one who stood by is recorded
    home.instance.players.forEach(other => other !== player && other.sendMessage(`${player.displayName} has shattered the stone!`));
    endGame(home, 'attack_stone', player);
    await schedule(LIES_TICKS);
    if (games.get(home) === game) {
        games.delete(home);
        npc.despawn();
        const [room, spot] = [home.roomOf(piece), home.spotAt(piece)];
        if (room && spot) {
            home.showSpot(room, spot);
        }
    }
};

/** No spell at it, by any way of casting. */
setAttackRule('house-attack-stone', (player, target, means) =>
    means === 'magic' && games.get(homeOf(player)!)?.npc === target ? "You can't attack this npc." : undefined,
);

export default {
    pluginId: 'rs:house_attack_stone',
    hooks: [
        { type: 'object_interaction', objectIds: [...kindOf.keys()], options: 'set-up', walkTo: true, handler: setUp },
        { type: 'npc_interaction', npcs: STONES, options: 'hit', walkTo: false, handler: strikeOnce },
        { type: 'combat_hit', npcs: STONES, sources: 'player', targets: 'npc', handler: struck },
    ],
} satisfies ContentPlugin;
