import { PASS } from '@engine/action/hook/action-hook';
import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import type { PluginHook } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { mesbox } from '@plugins/skills/thieving/thieving';
import { isFremennik } from './stages';

/**
 * What in Rellekka is for its own people alone: "You must complete this Quest to get full access to Relleka" (Jagex's manual, 1838, of 13
 * August 2006). Its wheel, its anvils, its furnaces, its pottery and its fires, by Lost City 289's scripts of each craft, in OSRS's words.
 */
const FACILITIES: { objects: string[]; named: string; options?: string }[] = [
    { objects: ['rs:object/4309'], named: 'spinning wheel', options: 'spin' },
    { objects: ['rs:object/4306'], named: 'anvil' },
    { objects: ['rs:object/4304', 'rs:object/4305'], named: 'furnace', options: 'smelt' },
    { objects: ['rs:object/4310'], named: 'pottery wheel' },
    { objects: ['rs:object/4308'], named: 'pottery oven', options: 'fire' },
];
const FIRES = ['rs:object/4265', 'rs:object/4266'];
/** In the house of Borrokar, whose fire anybody could cook on until 13 May 2013. */
const BORROKARS_FIRE = { x: 2681, y: 3690 };

const refuses = (player: Player, line: string): typeof PASS | undefined => {
    if (isFremennik(player)) {
        return PASS;
    }
    player.sendMessage(line);
    return undefined;
};
const onAFire = (player: Player, { x, y }: Position): typeof PASS | undefined =>
    x === BORROKARS_FIRE.x && y === BORROKARS_FIRE.y ? PASS : refuses(player, 'Only members of the Fremennik may use this fire.');

const usedOn = (objectIds: string[], handler: ItemOnObjectActionHook['handler']): ItemOnObjectActionHook & { type: 'item_on_object' } => ({
    type: 'item_on_object',
    objectIds,
    walkTo: true,
    first: true,
    handler,
});
const clicked = (
    objectIds: string[],
    options: string,
    handler: ObjectInteractionActionHook['handler'],
): ObjectInteractionActionHook & { type: 'object_interaction' } => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    first: true,
    handler,
});

/** The chest by the smithy, in which nobody has found a thing. */
const CHEST = { shut: 4252, open: 4253 } as const;
const STANDS_OPEN_FOR = standsFor(300);
const OPENS = { animation: 536, sound: 'rs:sound/chest_open' } as const;
const SHUTS = { animation: 535, sound: 'rs:sound/chest_close' } as const;
/** Of 128: Lost City 289's author counted 151 searches in Old School. */
const FINDS_NOTHING_INTERESTING = 16;
const TURNS_OUT_TO_BE_NOTHING = 1;
const searchesChest = async (player: Player): Promise<void> => {
    player.sendMessage('You search the chest...');
    if (!(await waitsThere(player, 3))) {
        return;
    }
    const roll = randomBetween(1, 128);
    if (roll <= FINDS_NOTHING_INTERESTING) {
        player.sendMessage("You don't find anything interesting.");
    } else if (roll > 128 - TURNS_OUT_TO_BE_NOTHING) {
        player.sendMessage('You think you find something nice...');
        player.sendMessage('But it turns out to be nothing.');
    } else {
        player.sendMessage('You find nothing inside.');
    }
};
const chest = { type: 'object_interaction', walkTo: true } as const;

export const TOWN = [
    ...FACILITIES.flatMap(({ objects, named, options }) => {
        const line = `Only Fremenniks may use this ${named}.`;
        return [
            usedOn(objects, ({ player }) => refuses(player, line)),
            // Clicked, the wheel alone says it in a box
            ...(options
                ? [
                      clicked(objects, options, ({ player }) => {
                          if (options === 'spin' && !isFremennik(player)) {
                              mesbox(player, line);
                              return undefined;
                          }
                          return refuses(player, line);
                      }),
                  ]
                : []),
        ];
    }),
    usedOn(FIRES, ({ player, position }) => onAFire(player, position)),
    {
        ...chest,
        objectIds: `rs:object/${CHEST.shut}`,
        options: 'open',
        scriptArriveDelay: true,
        handler: ({ player, object }) =>
            afterTheGesture(player, OPENS, () => void showStage(player.instance, object, CHEST.open, STANDS_OPEN_FOR)),
    },
    {
        ...chest,
        objectIds: `rs:object/${CHEST.open}`,
        options: 'close',
        scriptArriveDelay: true,
        handler: ({ player, object }) =>
            afterTheGesture(player, SHUTS, () => void showStage(player.instance, object, CHEST.shut, STANDS_OPEN_FOR)),
    },
    { ...chest, objectIds: `rs:object/${CHEST.open}`, options: 'search', handler: ({ player }) => searchesChest(player) },
] satisfies PluginHook[];
