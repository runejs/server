import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcDyingActionHandler } from '@engine/action/pipe/npc-dying.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { CREATURE_NPCS, PORTALS, at, inBox, island, lander } from './data';
import { GATE_IDS, REPAIRABLE_IDS } from './defences';
import { REPAIR_POINTS, SQUIRE, fellInAGame, gameOf, gameWith, isPest } from './game';
import { board, climbOut } from './lander';
import { RECRUITER, explain, recruit } from './recruiter';
import { climbTower } from './towers';

/**
 * Pest Control, since 18 April 2006: the lander at the Void Knights' Outpost, and a copy of the island for each boat (game.ts). Jagex's guide
 * (archived 5 December 2006) and the RuneScape wiki as of 31 October 2006 have the rules; what they leave open is measured in OSRS's recordings.
 *
 * Not here: the portals' shields, which came later; the points' rewards; and a portal's spinners bursting with it, which no source of 2006 has.
 */
const HAMMER = 'rs:hammer';
const LOGS = 'rs:logs';
const REPAIR = 3931;
const REPAIR_SOUND = 'rs:sound/pest_hammer';
const KNIGHTS = [3783, 3784, 3785].map(id => `rs:void_knight:${id}`).concat('rs:void_knight');

/** A player's blow on what the portals let out, or on a portal, counts to the fifty the reward wants. */
const struck: combatHitActionHandler = ({ hit, source, target }) => {
    if (source && isPlayer(source) && isNpc(target) && isPest(target as Npc)) {
        gameOf(source as Player)?.credit(source as Player, hit.damage);
    }
};

const dying: npcDyingActionHandler = ({ npc }) => gameWith(npc)?.dying(npc);

/** "If you die during this minigame, you will keep your items", and come back by the lander on the island. */
const deathRules: playerDeathRulesActionHandler = ({ player, rules }) => {
    const game = gameOf(player);
    if (game) {
        rules.dropItems = false;
        rules.respawnAt = game.landingTile();
    } else if (fellInAGame(player)) {
        rules.dropItems = false;
        rules.respawnAt = at(lander.outside);
    }
};

/** One who was in a game when the server stopped is saved on the island, where no boat lands without one: back to the Outpost with them. */
const onLogin: playerInitActionHandler = ({ player }) => {
    if (inBox(player.position, island)) {
        void schedule(1).then(() => {
            if (!player.hasLeft && !gameOf(player) && inBox(player.position, island)) {
                player.teleport(at(lander.outside));
            }
        });
    }
};

/**
 * Heard by who opens it alone (recorded, OSRS). UNVERIFIED (MT-64): that shutting it sounds as every gate's does; nobody recorded does.
 */
const swingGate: objectInteractionActionHandler = ({ player, object, option }) => {
    if (gameOf(player)?.defences.swing(object)) {
        player.playSound(option === 'open' ? 'rs:sound/gate_open' : 'rs:sound/gate_close');
    }
};

/**
 * UNVERIFIED (PC-13): the words for what is missing, which are ours, and that each repair takes one log and mends one stage. That it takes logs and a
 * hammer, and counts five, is Jagex's guide's; the animation and the sound are his by name. A film of 2006 of a repair would settle them.
 */
const repair: objectInteractionActionHandler = async ({ player, object }) => {
    const game = gameOf(player);
    if (!game) {
        return;
    }
    if (!player.inventory.has(gameId(HAMMER))) {
        player.sendMessage('You need a hammer to repair this.');
        return;
    }
    const logs = player.inventory.findIndex(gameId(LOGS));
    if (logs === -1) {
        player.sendMessage('You need some logs to repair this.');
        return;
    }
    if (!game.defences.repair(object)) {
        return;
    }
    player.removeItem(logs);
    player.playAnimation(REPAIR);
    player.playSound(REPAIR_SOUND);
    game.credit(player, REPAIR_POINTS);
};

/** The Squire on the island: the OSRS wiki's Transcript:Squire (Void Knights). UNVERIFIED (PC-3): the words. A film of 2006 would settle them. */
const talkToSquire: npcInteractionActionHandler = async ({ player, npc }) => {
    let leaves = false;
    const menu = (): DialogueTree => [
        options => [
            `What's going on?`,
            [
                player => [Mood.neutral, `What's going on?`],
                squire => [
                    Mood.neutral,
                    `This island is being invaded by outsiders and the Void Knight over there is using a ritual to unsummon their portals. We must defend the Void Knight at all costs, however if you get an opening you can destroy the portals yourself.`,
                ],
            ],
            `How do I repair things?`,
            [
                player => [Mood.neutral, `How do I repair things?`],
                squire => [
                    Mood.neutral,
                    `There are trees on the island. You'll need to chop them down for logs and use a hammer to repair the defences. Be careful though, the trees here don't grow back very fast so your resources are limited!`,
                ],
            ],
            `I want to leave.`,
            [
                player => [Mood.neutral, `I want to leave.`],
                squire => [Mood.neutral, `Away you go then, the lander will take you back.`],
                execute(() => {
                    leaves = true;
                }),
            ],
            `I'd better get back to it then.`,
            [player => [Mood.neutral, `I'd better get back to it then.`]],
        ],
    ];
    await dialogue([player, { npc, key: 'squire' }], [squire => [Mood.neutral, `Be quick, we're under attack!`], ...menu()]);
    if (leaves) {
        gameOf(player)?.leave(player);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:pest_control',
    hooks: [
        { type: 'object_interaction', objectIds: 'rs:object/14315', options: 'cross', walkTo: true, handler: board },
        { type: 'object_interaction', objectIds: 'rs:object/14314', options: 'climb', walkTo: true, handler: climbOut },
        { type: 'object_interaction', objectIds: 'rs:object/14296', options: 'climb', walkTo: true, handler: climbTower },
        {
            type: 'object_interaction',
            objectIds: GATE_IDS.map((id): `rs:object/${number}` => `rs:object/${id}`),
            options: ['open', 'close'],
            walkTo: true,
            handler: swingGate,
        },
        {
            type: 'object_interaction',
            objectIds: REPAIRABLE_IDS.map((id): `rs:object/${number}` => `rs:object/${id}`),
            options: 'repair',
            walkTo: true,
            handler: repair,
        },
        { type: 'combat_hit', sources: 'player', targets: 'npc', handler: struck },
        { type: 'npc_dying', npcs: [...CREATURE_NPCS, ...PORTALS.map(({ npc }) => npc), ...KNIGHTS], handler: dying },
        { type: 'player_death_rules', handler: deathRules },
        { type: 'player_init', handler: onLogin },
        { type: 'npc_init', npcs: RECRUITER, handler: recruit },
        { type: 'npc_interaction', npcs: RECRUITER, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: explain },
        { type: 'npc_interaction', npcs: SQUIRE, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToSquire },
    ],
};

export default plugin;
