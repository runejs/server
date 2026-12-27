import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import {
    GANG_DOOR,
    PHOENIX_CROSSBOW,
    PHOENIX_HALF,
    Phoenix,
    STRAVEN,
    WEAPONSMASTER,
    gangsOf,
    isBlackArm,
    isPhoenix,
    npcNear,
    owns,
} from './stages';
import { blackArmDog, cantEnter, mission, talkWithStraven } from './straven';

/**
 * The Phoenix Gang's places: the hideout under Varrock behind Straven's door (2397), its chest (2403, open 2404) with
 * one half of the shield, the ladder back up (2405), and the weapon store at the front (its door 2398, the
 * Weaponsmaster upstairs, two crossbows on the floor). 377's quest_blackarmgang.rs2, weaponsmaster.rs2 and the
 * ladder's line in ladders.rs2 (phoenixladder).
 *
 * The doors are walked through as 377's ~open_hideout_door has it: the door swings for three ticks; a player on the
 * door's own row (inside) steps out, one outside is put on the door's tile, which is inside.
 */

/** The doors standing open in their own look, as the Black Arm Gang's is recorded; 377 hangs another. */
const OPEN_DOOR = 1532;
/** How near the door Straven stops a player (377's npc_find distance). */
const STRAVEN_GUARDS = 1;
/** How near the Weaponsmaster sees a crossbow taken. */
const WEAPONSMASTER_SEES = 10;

const OPEN_CHEST = 2404;
const SHUT_CHEST = 2403;
const CHEST_OPEN_TICKS = standsFor(300);
/** human_openchest and human_closechest; chest_open and chest_close by their 435 ids. */
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
const CHEST_OPEN_SOUND = 'rs:sound/chest_open';
const CHEST_CLOSE_SOUND = 'rs:sound/chest_close';
/** With the weapon store's refusal, as OSRS records it at this very door (3218 t1367). */
const LOCKED_SOUND = 'rs:sound/locked';

/** Where the ladder up from the hideout lands (377's 0_50_52_44_54), and its reach-up animation. */
/** As recorded (OSRS 3218 t524); Lost City 377 has 3244,3382. */
const LADDER_TOP = new Position(3243, 3383, 0);
const CLIMB_UP_ANIMATION = 828;
const CLIMB_TICKS = 1;

/** The hideout's door: open to a Phoenix and to anyone leaving, Straven's business otherwise. */
export const openHideoutDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const leaving = onDoorAxis(player, object);
    if (isPhoenix(player) || leaving) {
        player.sendMessage('The door automatically opens for you.');
        await walkThroughDoor(player, object, OPEN_DOOR, leaving, GANG_DOOR);
        return;
    }
    const straven = npcNear(player, STRAVEN, STRAVEN_GUARDS);
    if (straven) {
        const tree = isBlackArm(player)
            ? blackArmDog
            : gangsOf(player).phoenix === Phoenix.spokenStraven
              ? mission(player)
              : cantEnter(player);
        await talkWithStraven(player, straven, tree);
        return;
    }
    player.sendMessage('The door is securely locked.');
};

export const openChest: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: OPEN_ANIMATION, sound: CHEST_OPEN_SOUND }, () =>
        showLocAs(player, { ...object, objectId: SHUT_CHEST } as LandscapeObject, OPEN_CHEST, CHEST_OPEN_TICKS),
    );

export const closeChest: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: CLOSE_ANIMATION, sound: CHEST_CLOSE_SOUND }, () =>
        showLocAs(player, { ...object, objectId: SHUT_CHEST } as LandscapeObject, SHUT_CHEST),
    );

/** The chest's half of the shield, once: never to a player who has it (carried or banked) or has finished as a Phoenix. */
export const searchChest: objectInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [text => `You search the chest.`]);
    if (gangsOf(player).phoenix === Phoenix.complete || owns(player, PHOENIX_HALF)) {
        await dialogue([player], [text => `The chest is empty.`]);
        return;
    }
    // 377 adds it once the box is read
    if (await dialogue([player], [item => [PHOENIX_HALF, `You find half a shield, which you take.`]])) {
        giveOrDrop(player, { itemId: gameId(PHOENIX_HALF), amount: 1 });
    }
};

export const climbOutOfHideout: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(CLIMB_UP_ANIMATION);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(LADDER_TOP);
};

/** The weapon store's door: the key lets the player in, and anyone inside slips out. */
const throughWeaponStoreDoor = async (player: Player, door: LandscapeObject, keyUsed: boolean): Promise<void> => {
    const leaving = onDoorAxis(player, door);
    if (!leaving && !keyUsed) {
        player.sendMessage('The door is securely locked.');
        player.playSound(LOCKED_SOUND);
        return;
    }
    player.sendMessage(keyUsed ? 'You unlock the door.' : 'You slip out through the door.');
    await walkThroughDoor(player, door, OPEN_DOOR, leaving, GANG_DOOR);
};

export const openWeaponStoreDoor: objectInteractionActionHandler = ({ player, object }) => throughWeaponStoreDoor(player, object, false);

export const keyOnWeaponStoreDoor: itemOnObjectActionHandler = ({ player, object }) => throughWeaponStoreDoor(player, object, true);

export const talkToWeaponsmaster: npcInteractionActionHandler = async ({ player, npc }) => {
    if (isPhoenix(player)) {
        await dialogue(
            [player, { npc, key: 'weaponsmaster' }],
            [
                player => [Mood.neutral, `Hello.`],
                weaponsmaster => [Mood.happy, `Hello fellow Phoenix! What are you after?`],
                options => [
                    `I'm after a weapon or two.`,
                    [
                        player => [Mood.neutral, `I'm after a weapon or two.`],
                        weaponsmaster => [Mood.neutral, `No problem. Feel free to look around.`],
                    ],
                    `I'm looking for treasure.`,
                    [
                        player => [Mood.neutral, `I'm looking for treasure.`],
                        weaponsmaster => [Mood.happy, `We've not got any up here. Go mug someone somewhere if you want some treasure.`],
                    ],
                ],
            ],
        );
        return;
    }
    const said = await dialogue(
        [player, { npc, key: 'weaponsmaster' }],
        [player => [Mood.neutral, `Hello.`], weaponsmaster => [Mood.angry, `Hey! Who are you? You're not meant to be here!`]],
    );
    if (said) {
        turnOn(npc, player);
    }
};

/**
 * A crossbow taken with the Weaponsmaster about (377's opobj3 on phoenix_crossbow, which looks for him around the
 * player, not the store): he stops it, scolding a Phoenix and setting on anyone else. Refused here, the pick-up
 * says nothing more; undefined lets it be.
 */
export const crossbowGuarded = (player: Player, itemId: number): string[] | undefined => {
    if (itemId !== gameId(PHOENIX_CROSSBOW)) {
        return undefined;
    }
    const weaponsmaster = npcNear(player, WEAPONSMASTER, WEAPONSMASTER_SEES);
    if (!weaponsmaster) {
        return undefined;
    }
    const participants = [player, { npc: weaponsmaster, key: 'weaponsmaster' }];
    if (isPhoenix(player)) {
        void dialogue(participants, [weaponsmaster => [Mood.angry, `Hey! That's Stravens'! He won't like you messing with that!`]]);
    } else {
        // He sets on the thief once told, as 377's ~npc_retaliate after the line
        void dialogue(participants, [weaponsmaster => [Mood.angry, `Stop! thief!`]]).then(said => said && turnOn(weaponsmaster, player));
    }
    return [];
};
