import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { stepThrough, swingDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { type Done, does, hasDone } from './stages';

/**
 * The strange wall that Silas had put in below the lighthouse, whose key is a rune of each element, a blade and an arrow: quest_horror.rs2. Its two
 * middle panes take them, the right one is the way in and the left one the way out.
 */
export const PANES = ['rs:object/4543', 'rs:object/4544'];
export const WAY_IN = 'rs:object/4545';
export const WAY_OUT = 'rs:object/4546';
const LEAF = { in: 4549, out: 4548 };

interface Slot {
    part: Done;
    /** What it is called as it goes in, and in a slot that is full. */
    named: string;
    kind: 'rune' | 'weapon' | 'arrow';
    /** Its place in the window, and its picture there empty and full. */
    child: number;
    models: [empty: number, full: number];
}
const SLOTS: Slot[] = [
    { part: 'fire', named: 'a fire rune', kind: 'rune', child: 2, models: [4513, 4514] },
    { part: 'air', named: 'an air rune', kind: 'rune', child: 3, models: [4509, 4510] },
    { part: 'earth', named: 'an earth rune', kind: 'rune', child: 4, models: [4511, 4512] },
    { part: 'water', named: 'a water rune', kind: 'rune', child: 5, models: [4520, 4521] },
    { part: 'arrow', named: 'an arrow', kind: 'arrow', child: 6, models: [4518, 4519] },
    { part: 'sword', named: 'a sword', kind: 'weapon', child: 7, models: [4516, 4517] },
];
const RUNES: Partial<Record<Done, string>> = {
    fire: 'rs:fire_rune',
    air: 'rs:air_rune',
    earth: 'rs:earth_rune',
    water: 'rs:water_rune',
};
const WINDOW = 142;

/**
 * Whether it is a blade, by the ways it strikes, or an arrow.
 *
 * UNVERIFIED (HD-12): that every weapon will do which stabs or slashes is Lost City 289's, "seems like"; that an ogre's arrow will not is tip.it's of
 * September 2006. A film of others tried would settle it.
 */
const BLADES = ['dagger', 'slash_sword'];
const slotFor = (itemId: number): Slot | undefined => {
    const details = findItem(itemId);
    const { weaponInfo } = details?.equipmentData ?? {};
    return SLOTS.find(({ part, kind }) => {
        switch (kind) {
            case 'rune':
                return gameId(RUNES[part]!) === itemId;
            case 'weapon':
                return weaponInfo !== undefined && BLADES.includes(weaponInfo.style);
            default:
                return (details?.groups?.includes('arrow') ?? false) && !details?.groups?.includes('ogre_arrows');
        }
    });
};

const isOpen = (player: Player): boolean => hasDone(player, ...SLOTS.map(({ part }) => part));

export const putsIntoWall: itemOnObjectActionHandler = async ({ player, item }) => {
    const slot = slotFor(item.itemId);
    if (!slot) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    const { part, kind, named } = slot;
    if (hasDone(player, part)) {
        player.sendMessage(`There is no space to put ${kind === 'weapon' ? 'a weapon' : named} into the wall.`);
        return;
    }
    let isSure = false;
    await dialogue(
        [player],
        [
            player => [Mood.confused, `I don't think I'll get that back if I put it in there.`],
            options => titled(`Really place the ${kind} into the door?`, [`Yes`, [execute(() => (isSure = true))], `No`, []]),
        ],
    );
    if (!isSure || hasDone(player, part) || player.removeFirstItem(item.itemId) === -1) {
        return;
    }
    does(player, part);
    player.sendMessage(`You place ${named} into the slot in the wall.`);
    if (isOpen(player)) {
        player.sendMessage('You hear the sound of something moving within the wall.');
        player.playSound('rs:sound/strangedoor_sound');
    }
};

export const studiesWall: objectInteractionActionHandler = ({ player, position }) => {
    if (player.position.y >= position.y) {
        player.sendMessage('You cannot see anything unusual about the wall from this side.');
        return;
    }
    for (const { part, child, models } of SLOTS) {
        player.outgoingPackets.updateWidgetModel1(WINDOW, child, models[hasDone(player, part) ? 1 : 0]);
    }
    player.interfaceState.openWidget(WINDOW, { slot: 'screen', multi: false });
};

/** Open and shut by itself: heard as it does each, two ticks apart. */
const SHUTS_AFTER = 2;
const passes = (player: Player, pane: LandscapeObject, leaf: number, to: Position): void => {
    stepThrough(player, to);
    void swingDoor(player.instance, pane, leaf);
    player.playSound('rs:sound/strangedoor_open');
    void schedule(SHUTS_AFTER).then(() => {
        if (player.inWorld) {
            player.playSound('rs:sound/strangedoor_close');
        }
    });
};
const FROM_THIS_SIDE = 'The door cannot be opened from this side.';

export const goesIn: objectInteractionActionHandler = ({ player, object }) => {
    if (!isOpen(player)) {
        player.sendMessage('You cannot see any way to move this part of the wall...');
    } else if (player.position.y >= object.y) {
        player.sendMessage(FROM_THIS_SIDE);
    } else {
        passes(player, object, LEAF.in, new Position(object.x, object.y, object.level));
    }
};
export const goesOut: objectInteractionActionHandler = ({ player, object }) => {
    if (player.position.y < object.y) {
        player.sendMessage(FROM_THIS_SIDE);
    } else {
        passes(player, object, LEAF.out, new Position(object.x, object.y - 1, object.level));
    }
};
