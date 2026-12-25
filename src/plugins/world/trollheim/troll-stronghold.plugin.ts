import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { NEEDS_A_REASON, wantsStage } from './trolls-quest';

/**
 * The trolls' stronghold, in at the front and up and down its stairs, as far as its own locks. Its keys are what the prison, the two cells in it and the storeroom want, each with its line for
 * one who has none; and the secret door at the back opens to whoever has once come out by it.
 *
 * Every way through it is as Lost City has it, and as OSRS records it (capture 739, from tick 2051): the front door, three of the
 * eight ends of the stairs and the drawers. Its doors are door.plugin.ts's.
 *
 * Not here: the ladder to the roof (18833, 18834), which came with My Arm's Big Adventure on 4 December 2006.
 */
const FRONT_DOOR = 3771;
const EXITS = [3772, 3773, 3774];
const INSIDE = new Position(2837, 10090, 2);
const BEFORE_IT = new Position(2840, 3690, 0);

const SECRET_DOOR = 3762;
const SECRET_EXIT = 3761;
const BEHIND_IT = new Position(2823, 10050, 0);
const AT_THE_BACK = new Position(2827, 3646, 0);
const KNOWS_THE_BACK = 'openedTrollStrongholdsBackDoor';

const PRISON_DOOR = 3780;
const CELLS = [3765, 3767];
const STOREROOM = 3810;
const LOCKED = 'rs:sound/locked';

const STAIRS_UP = 3788;
const STAIRS_DOWN = 3789;
/** From the stairs' own tile, by the way they face: west, north and east. */
const UP = [
    [0, 3],
    [3, 0],
    [0, -1],
];
const DOWN = [
    [0, -2],
    [-2, 0],
    [0, 3],
];

const DRAWERS = { closed: 3816, open: 3817 };
const OPEN_DRAWERS = { animation: 536, sound: 'rs:sound/cupboard_open' };
const SHUT_DRAWERS = { animation: 535, sound: 'rs:sound/cupboard_close' };
const DRAWERS_STAY_OPEN = standsFor(300);

const GUARDS = [1142, 1143, 1144, 1145, 1146, 1147, 1148, 1149, 1150].map(id => `rs:guard:${id}`);
const SNORE = 'rs:sound/troll_snore';
const SNORES_EVERY = [8, 16] as const;
const HEARD_WITHIN = 4;

/**
 * "To gain access to the Troll Stronghold you must start the Troll Stronghold quest" (Jagex's Knowledge Base, article 2659, as of
 * 2 November 2006). The server has no such quest yet, so both ways in stand open until it is registered. The way out asks for nothing.
 *
 * UNVERIFIED (CW-89): that it is the doors that ask, and what they say. Lost City 377's ask for nothing, since the rocks and the arena
 * on the way up do (trollheim.plugin.ts); the line is that of his rocks. A film of 2006 of one turned away here would settle it.
 */
const mayGoIn = (player: Player): boolean => {
    if (wantsStage(player, 1)) {
        player.sendMessage(NEEDS_A_REASON);
        return false;
    }
    return true;
};

const frontDoor = ({ player }: ObjectInteractionAction): void => {
    if (mayGoIn(player)) {
        player.teleport(INSIDE.copy());
    }
};

const climb =
    (landings: number[][], levels: number): objectInteractionActionHandler =>
    ({ player, object: { x, y, level, orientation } }) => {
        const [dx, dy] = landings[orientation];
        player.teleport(new Position(x + dx, y + dy, level + levels));
    };

const secretDoor = ({ player }: ObjectInteractionAction): void => {
    if (!player.savedMetadata[KNOWS_THE_BACK]) {
        player.sendMessage("You don't know how to open the secret door.");
        return;
    }
    if (!mayGoIn(player)) {
        return;
    }
    player.teleport(BEHIND_IT.copy());
    player.sendMessage('You open the secret door.');
};

const secretExit = ({ player }: ObjectInteractionAction): void => {
    player.savedMetadata[KNOWS_THE_BACK] = true;
    player.teleport(AT_THE_BACK.copy());
    player.sendMessage('You open the door.');
};

const cell = ({ player }: ObjectInteractionAction): void => {
    player.playSound(LOCKED);
    player.sendMessage('You need a key to unlock the door.');
};

const move = (player: Player, { animation, sound }: typeof OPEN_DRAWERS): void => {
    player.playAnimation(animation);
    player.playSound(sound);
};

const openDrawers = ({ player, object }: ObjectInteractionAction): void => {
    move(player, OPEN_DRAWERS);
    void player.instance.replaceGameObject(DRAWERS.open, object, DRAWERS_STAY_OPEN);
};

const shutDrawers = ({ player, object }: ObjectInteractionAction): void => {
    move(player, SHUT_DRAWERS);
    void player.instance.replaceGameObject(DRAWERS.closed, object);
};

const searchDrawers: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the drawers...');
    await player.delayManager.scriptDelay(0);
    player.sendMessage("You don't find anything.");
};

const snore: npcInitActionHandler = ({ npc }) => {
    const sleep = async (): Promise<void> => {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: randomBetween(...SNORES_EVERY), pausable: true });
            activeWorld.playLocationSound(npc.position, npc.instance.instanceId, SNORE, 1, HEARD_WITHIN);
        }
    };
    // Gone from the world: it sleeps no more
    sleep().catch(() => undefined);
};

const hook = (ids: number[], options: string, handler: objectInteractionActionHandler, scriptArriveDelay = false): PluginHook => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}`),
    options,
    walkTo: true,
    scriptArriveDelay,
    handler,
});

const plugin: ContentPlugin = {
    pluginId: 'rs:troll_stronghold',
    hooks: [
        hook([FRONT_DOOR], 'enter', frontDoor),
        ...['leave', 'use'].map(option => hook(EXITS, option, ({ player }) => player.teleport(BEFORE_IT.copy()))),
        hook([SECRET_DOOR], 'open', secretDoor),
        hook([SECRET_EXIT], 'open', secretExit),
        hook([PRISON_DOOR], 'unlock', ({ player }) => player.sendMessage('You need a key.')),
        hook(CELLS, 'unlock', cell),
        hook([STOREROOM], 'open', ({ player }) => player.sendMessage('You need to find the right key to open this door.')),
        hook([STAIRS_UP], 'climb-up', climb(UP, 1), true),
        hook([STAIRS_DOWN], 'climb-down', climb(DOWN, -1), true),
        hook([DRAWERS.closed], 'open', openDrawers, true),
        hook([DRAWERS.open], 'close', shutDrawers, true),
        hook([DRAWERS.open], 'search', searchDrawers, true),
        { type: 'npc_init', npcs: GUARDS, handler: snore },
    ],
};

export default plugin;
