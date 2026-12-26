import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { carriesWeaponryOrArmour } from './entrana-search';
import { type Gangplank, Route, type Voyage, gangplankHooks, setSail } from './ship';

/**
 * The ship between Port Sarim and holy Entrana, as Lost City 377's monk_of_entrana.rs2 sails it: the Monk of Entrana
 * at Port Sarim searches the player (entrana-search.ts) and takes them over only without weapons or armour; the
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

/**
 * Three stand on the quay and three on the island, alike but for their looks: Jagex's shipmonk, shipmonk1_b and _c, and shipmonk2, _b and
 * _c. "By talking to the monks on the dock" (the RuneScape wiki, 14 November 2006); the third of the quay's is recorded searching a player
 * and taking them over (OSRS 312 t5467 to t5482).
 */
const AT_PORT_SARIM = ['rs:monk_of_entrana', 'rs:monk_of_entrana:2728', 'rs:monk_of_entrana:2729'];
const ON_ENTRANA = ['rs:monk_of_entrana:658', 'rs:monk_of_entrana:2730', 'rs:monk_of_entrana:2731'];

export default {
    pluginId: 'rs:entrana_ship',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: AT_PORT_SARIM,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: toEntrana,
        },
        {
            type: 'npc_interaction',
            npcs: ON_ENTRANA,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: fromEntrana,
        },
        ...gangplankHooks(GANGPLANKS),
    ],
};
