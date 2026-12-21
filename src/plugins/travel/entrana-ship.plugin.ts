import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import type { EquipmentSlot } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type Gangplank, Route, type Voyage, gangplankHooks, setSail } from './ship';

/**
 * The ship between Port Sarim and holy Entrana, as Lost City 377's monk_of_entrana.rs2 sails it: the Monk of Entrana
 * at Port Sarim searches the player and takes them over only without weapons or armour, as Saradomin wills it; the
 * monk on Entrana takes them back. The voyages are Lost City's p_delay(13) and p_delay(14), on the ship journey's
 * Entrana routes.
 */

const TO_ENTRANA: Voyage = {
    place: 'Entrana',
    route: Route.PORT_SARIM_TO_ENTRANA,
    destination: new Position(2834, 3331, 1),
    delay: 13,
};
const FROM_ENTRANA: Voyage = {
    place: 'Port Sarim',
    route: Route.ENTRANA_TO_PORT_SARIM,
    destination: new Position(3048, 3231, 1),
    delay: 14,
};

/**
 * What the monk will not let on board, by the 435 items' equipment slots: Lost City's has_entrana_restricted_items
 * lists the categories of weapons, helmets, bodies, legs, shields, gloves and capes, carried or worn; boots, amulets,
 * rings and ammunition pass. Cannon parts, carried, are refused too.
 */
const RESTRICTED_SLOTS: ReadonlySet<EquipmentSlot> = new Set(['head', 'back', 'main_hand', '2h', 'off_hand', 'torso', 'legs', 'hands']);
const CANNON_PARTS = ['rs:cannon_base', 'rs:cannon_stand', 'rs:cannon_barrels', 'rs:cannon_furnace'].map(key => gameId(key));

const carriesWeaponryOrArmour = (player: Player): boolean => {
    const restricted = (itemId: number) => {
        const slot = findItem(itemId)?.equipmentData?.equipmentSlot;
        return slot !== undefined && RESTRICTED_SLOTS.has(slot);
    };
    const carried = player.inventory.items.filter(item => !!item).map(item => item!.itemId);
    const worn = player.equipment.items.filter(item => !!item).map(item => item!.itemId);
    return carried.some(id => restricted(id) || CANNON_PARTS.includes(id)) || worn.some(restricted);
};

/** The Monk of Entrana at Port Sarim (shipmonk): a search, then the voyage, or the monks' refusal. */
const toEntrana = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const monk = { npc: npc as Npc, key: 'monk' };
    let going = false;
    await dialogue(
        [player, monk],
        [
            monk => [
                Emote.POMPOUS,
                "Do you seek passage to holy Entrana? If so, you must leave your weaponry and armour behind. This is Saradomin's will.",
            ],
            options => [
                'No, not right now.',
                [player => [Emote.GENERIC, 'No, not right now.'], monk => [Emote.GENERIC, 'Very well.']],
                "Yes, okay, I'm ready to go.",
                [
                    player => [Emote.HAPPY, "Yes, okay, I'm ready to go."],
                    monk => [Emote.GENERIC, 'Very well. One moment please.'],
                    text => 'The monk quickly searches you.',
                    execute(() => (going = true)),
                ],
            ],
        ],
    );
    if (!going) {
        return;
    }
    if (carriesWeaponryOrArmour(player)) {
        await dialogue(
            [player, monk],
            [
                monk => [
                    Emote.ANGRY,
                    "NO WEAPONS OR ARMOUR are permitted on holy Entrana AT ALL. We will not allow you to travel there in breach of mighty Saradomin's edict.",
                ],
                monk => [
                    Emote.GENERIC,
                    'Do not try and deceive us again. Come back when you have laid down your Zamorakian instruments of death.',
                ],
            ],
        );
        return;
    }
    await dialogue([player, monk], [monk => [Emote.GENERIC, 'All is satisfactory. You may board the boat now.']]);
    await setSail(player, TO_ENTRANA, 'After a quick search, the monk smiles at you and allows you to board.');
};

/** The monk on Entrana (shipmonk2): back to Port Sarim. */
const fromEntrana = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    let going = false;
    await dialogue(
        [player, { npc: npc as Npc, key: 'monk' }],
        [
            monk => [Emote.HAPPY, 'Do you wish to leave holy Entrana?'],
            options => [
                "Yes, I'm ready to go.",
                [
                    player => [Emote.GENERIC, "Yes, I'm ready to go."],
                    monk => [Emote.HAPPY, "Okay, let's board..."],
                    execute(() => (going = true)),
                ],
                'Not just yet.',
                [player => [Emote.GENERIC, 'Not just yet.']],
            ],
        ],
    );
    if (going) {
        await setSail(player, FROM_ENTRANA, 'The ship takes you to Port Sarim.');
    }
};

/** The Entrana ships' gangplanks: Lost City's ship_to_entrana and ship_from_entrana, with no word on boarding. */
const GANGPLANKS: Gangplank[] = [
    // At Port Sarim, the ship to Entrana
    { object: 'rs:object/2412', boarding: true, quiet: true },
    { object: 'rs:object/2413', boarding: false },
    // At Entrana, the ship to Port Sarim
    { object: 'rs:object/2414', boarding: true, quiet: true },
    { object: 'rs:object/2415', boarding: false },
];

export default {
    pluginId: 'rs:entrana_ship',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:monk_of_entrana', options: 'talk-to', walkTo: true, handler: toEntrana },
        { type: 'npc_interaction', npcs: 'rs:monk_of_entrana:658', options: 'talk-to', walkTo: true, handler: fromEntrana },
        ...gangplankHooks(GANGPLANKS),
    ],
};
