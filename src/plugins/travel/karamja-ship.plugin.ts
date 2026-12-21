import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isBoundForCrandor, paysFareToKaramja, worksAtThePlantation } from '@plugins/quests/f2p-quest-states';
import { coinsHeld, payCoins, takeItems } from './fare';
import { TO_ARDOUGNE, TO_KARAMJA, TO_PORT_SARIM, type Voyage, setSail } from './ship';

/**
 * The ship between Port Sarim and Musa Point on Karamja, as 2004Scape has it: Port Sarim's sailors take 30 coins for
 * the trip out (area_port_sarim/scripts/sailors.rs2), and Karamja's customs officer searches the player for rum
 * before taking 30 coins for the trip back (area_karamja/scripts/customs_officer.rs2). The gangplanks
 * (general_use/scripts/gangplank.rs2) take the player on board and off; boarding is not sailing, and the plank says
 * whom to speak to. Pay-fare, which the 435 gives them both, skips the talk (and the search) once Pirate's Treasure is done.
 */

const FARE = 30;

/** inv_del(inv, karamja_rum, 28): all the rum a pack holds. */
const RUM_CONFISCATED = 28;

/** 2004Scape's chat faces, by the animation each plays (chatquiz1 is 554, which the Emote names POMPOUS). */
const QUIZ = Emote.POMPOUS;
const NEUTRAL = Emote.GENERIC;
const HAPPY = Emote.HAPPY;
const SAD = Emote.SAD;
const SHOCK = Emote.SHOCKED;
const SHIFTY = Emote.SKEPTICAL;
const BORED = Emote.VERY_SAD;

const SAILORS = ['rs:captain_tobias', 'rs:seaman_lorris', 'rs:seaman_thresnor'];
const CUSTOMS_OFFICER = 'rs:customs_officer';

/** Short of the fare, in the OSRS wiki's words (Lost City's add "actually"; the wiki ranks first). */
const NOT_ENOUGH = "Oh dear, I don't seem to have enough money.";

/** "Ok." or "Yes please.", then the fare, or not enough money. True when paid. */
const payFare = async (player: Player, paid?: string): Promise<boolean> => {
    if (coinsHeld(player) < FARE) {
        await dialogue([player], [player => [SAD, NOT_ENOUGH]]);
        return false;
    }
    payCoins(player, FARE);
    if (paid) {
        player.sendMessage(paid);
    }
    return true;
};

/**
 * Where a customs officer's ship sails: from Brimhaven (west of x 2815) to Ardougne, from Musa Point to Port Sarim
 * (Lost City 377's customs_officer.rs2).
 */
const officersVoyage = (officer: Npc): Voyage => (officer.position.x < 2815 ? TO_ARDOUGNE : TO_PORT_SARIM);

/** The officer's boarding: one line, "You pay 30 coins and board the ship." (Lost City 377's $sail_msg, and the wiki). */
const OFFICER_PAID = 'You pay 30 coins and board the ship.';

const sail = (player: Player, voyage: Voyage): Promise<void> => setSail(player, voyage, 'and board the ship.');

/**
 * Pay-fare, the 435's third option on the sailors and the customs officer (OSRS's, since May 2006): no dialogue and
 * no search, the fare paid and the ship boarded at once, as an OSRS recording shows it (rune-js-research, rsprox
 * 1434). Short of the fare, the player says so in 2004Scape's words; no recording has that case. It is a reward of
 * Pirate's Treasure: before the quest is done, the option is the talk, so the customs officer searches for rum.
 */
const payFareTo =
    (voyage: (npc: Npc) => Voyage, talk: npcInteractionActionHandler, officer: boolean): npcInteractionActionHandler =>
    async details => {
        const { player, npc } = details;
        if (!paysFareToKaramja(player)) {
            await talk(details);
            return;
        }
        if (coinsHeld(player) < FARE) {
            if (officer) {
                // The OSRS wiki's transcript, for the officer's Pay-Fare
                player.sendMessage('You do not have enough coins to pay passage, you need 30.');
            } else {
                await dialogue([player], [player => [SAD, NOT_ENOUGH]]);
            }
            return;
        }
        payCoins(player, FARE);
        await setSail(player, voyage(npc as Npc), OFFICER_PAID);
    };

const talkToSailor: npcInteractionActionHandler = async ({ player, npc }) => {
    let going = false;
    const toCrandor: (string | DialogueTree)[] = isBoundForCrandor(player)
        ? [
              "I'd rather go to Crandor Isle.",
              [
                  player => [NEUTRAL, "I'd rather go to Crandor Isle."],
                  sailor => [SHOCK, 'No I need to stay alive,\nI have a wife and family to support.'],
              ],
          ]
        : [];
    const finished = await dialogue(
        [player, { npc, key: 'sailor' }],
        [
            sailor => [QUIZ, 'Do you want to go on a trip to Karamja?'],
            sailor => [NEUTRAL, 'The trip will cost you 30 coins.'],
            options => [
                ...toCrandor,
                'Yes please.',
                [player => [HAPPY, 'Yes please.'], execute(() => (going = true))],
                'No, thank you.',
                [player => [NEUTRAL, 'No, thank you.']],
            ],
        ],
    );
    if (finished && going && (await payFare(player, 'You pay the 30 coins...'))) {
        await sail(player, TO_KARAMJA);
    }
};

/** What the customs officer's search comes to. */
type Search = 'board' | 'rum' | 'refused' | null;

/** The rum found and taken. */
const confiscate = async (player: Player, officer: Npc, found: string, smuggle: boolean): Promise<void> => {
    await dialogue(
        [player, { npc: officer, key: 'officer' }],
        [officer => [NEUTRAL, found], player => [SHIFTY, "Umm... it's for personal use?"]],
    );
    takeItems(player, gameId('rs:karamjan_rum'), RUM_CONFISCATED);
    player.sendMessage('The customs officer confiscates your rum.');
    if (smuggle) {
        player.sendMessage('You will need to find some way to smuggle it off the island...');
    }
};

const carriesRum = (player: Player): boolean => player.inventory.has(gameId('rs:karamjan_rum'));

/** "Ok." to the boarding charge, or not. */
const boardingCharge = async (player: Player, officer: Npc, lines: DialogueTree): Promise<boolean> => {
    let paying = false;
    const finished = await dialogue(
        [player, { npc: officer, key: 'officer' }],
        [
            ...lines,
            options => [
                'Ok.',
                [player => [NEUTRAL, 'Ok.'], execute(() => (paying = true))],
                "Oh, I'll not bother then.",
                [player => [NEUTRAL, "Oh, I'll not bother then."]],
            ],
        ],
    );
    return finished && paying;
};

const talkToCustomsOfficer: npcInteractionActionHandler = async ({ player, npc: officer }) => {
    let journey = false;
    const asked = await dialogue(
        [player, { npc: officer, key: 'officer' }],
        [
            officer => [NEUTRAL, 'Can I help you?'],
            options => [
                'Can I journey on this ship?',
                [player => [QUIZ, 'Can I journey on this ship?'], execute(() => (journey = true))],
                'Does Karamja have unusual customs then?',
                [
                    player => [QUIZ, 'Does Karamja have any unusual customs then?'],
                    officer => [NEUTRAL, "I'm not that sort of customs officer."],
                ],
            ],
        ],
    );
    if (!asked || !journey) {
        return;
    }

    let charge: DialogueTree;
    if (worksAtThePlantation(player)) {
        if (carriesRum(player)) {
            await dialogue([player, { npc: officer, key: 'officer' }], [officer => [NEUTRAL, "Spot inspection. You don't mind do you?"]]);
            await confiscate(player, officer, 'Aha, trying to smuggle rum eh?', false);
            return;
        }
        charge = [
            officer => [NEUTRAL, 'Hey, I know you, you work at the plantation.'],
            officer => [NEUTRAL, "I don't think you'll try smuggling anything, you just need to pay a boarding charge of 30 coins."],
        ];
    } else {
        let search: Search = null;
        const searchAway = [player => [HAPPY, 'Search away, I have nothing to hide.'], execute(() => (search = 'board'))];
        const dontTouch = [
            player => [SHOCK, "You're not putting your hands on my things!"],
            officer => [BORED, "You're not getting on this ship then."],
            execute(() => (search = 'refused')),
        ];
        const searched = await dialogue(
            [player, { npc: officer, key: 'officer' }],
            [
                officer => [QUIZ, 'You need to be searched before you can board.'],
                options => [
                    'Why?',
                    [
                        player => [QUIZ, 'Why?'],
                        officer => [NEUTRAL, 'Because Asgarnia has banned the import of intoxicating\nspirits.'],
                        options => [
                            'Search away, I have nothing to hide.',
                            searchAway,
                            "You're not putting your hands on my things!",
                            dontTouch,
                        ],
                    ],
                    'Search away, I have nothing to hide.',
                    searchAway,
                    "You're not putting your hands on my things!",
                    dontTouch,
                ],
            ],
        );
        if (!searched || search !== 'board') {
            return;
        }
        if (carriesRum(player)) {
            await confiscate(player, officer, 'Aha, trying to smuggle rum are we?', true);
            return;
        }
        // Said even with nothing in the pack, as 2004Scape has it
        charge = [
            officer => [NEUTRAL, "Well you've got some odd stuff, but it's all legal. Now\nyou need to pay a boarding charge of 30 coins."],
        ];
    }

    if ((await boardingCharge(player, officer, charge)) && (await payFare(player))) {
        await setSail(player, officersVoyage(officer), OFFICER_PAID);
    }
};

/**
 * The gangplanks: across onto the plank, then a tick later onto the deck a level up (or the quay a level down), two
 * tiles on in the plank's direction, as `_gangplank_board` and `_gangplank_disembark` move the player.
 */
interface Gangplank {
    object: string;
    boarding: boolean;
    /** The plank's message as the player boards. */
    message?: string;
}

const GANGPLANKS: Gangplank[] = [
    // At Port Sarim: the ship to Karamja
    { object: 'rs:object/2083', boarding: true, message: 'You must speak to one of the sailors before it will set sail.' },
    { object: 'rs:object/2084', boarding: false },
    // At Musa Point: the ship to Port Sarim
    { object: 'rs:object/2081', boarding: true, message: 'You must speak to the Customs Officer before it will set sail.' },
    { object: 'rs:object/2082', boarding: false },
    // At Ardougne, the ship to Brimhaven (brimhavenshipplank), and at Brimhaven, the ship to Ardougne (ardougneshipplank)
    { object: 'rs:object/2085', boarding: true, message: 'You must speak to Captain Barnaby before it will set sail.' },
    { object: 'rs:object/2086', boarding: false },
    { object: 'rs:object/2087', boarding: true, message: 'You must speak to the Customs Officer before it will set sail.' },
    { object: 'rs:object/2088', boarding: false },
];

/** ~gangplank_dir_mod: west and north planks lead one way, east and south the other. */
const directionOf = (orientation: number): number => (orientation === 0 || orientation === 1 ? 1 : -1);

const cross =
    (plank: Gangplank): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const way = directionOf(object.orientation) * (plank.boarding ? 1 : -1);
        const alongX = object.orientation === 0 || object.orientation === 2;
        // Boarding steps +x for a west plank and -y for a north one
        const [dx, dy] = alongX ? [way, 0] : [0, -way];
        const levels = plank.boarding ? 1 : -1;
        const { x, y, level } = player.position;
        if (plank.boarding) {
            player.teleport(new Position(x + dx, y + dy, level));
        } else {
            // Off the ship the player walks onto the plank, as OSRS records it (cap1434 t2556); on, Lost City's step
            const queue = player.walkingQueue;
            queue.clear();
            queue.valid = true;
            queue.add(x + dx, y + dy);
        }
        try {
            await player.delayManager.scriptDelay(0);
        } catch {
            return;
        }
        player.teleport(new Position(x + 3 * dx, y + 3 * dy, level + levels));
        if (plank.boarding) {
            player.sendMessage('You board the ship.');
            if (plank.message) {
                player.sendMessage(plank.message);
            }
        }
    };

export default {
    pluginId: 'rs:karamja_ship',
    hooks: [
        { type: 'npc_interaction', npcs: SAILORS, options: 'talk-to', walkTo: true, handler: talkToSailor },
        { type: 'npc_interaction', npcs: CUSTOMS_OFFICER, options: 'talk-to', walkTo: true, handler: talkToCustomsOfficer },
        {
            type: 'npc_interaction',
            npcs: SAILORS,
            options: 'pay-fare',
            walkTo: true,
            handler: payFareTo(() => TO_KARAMJA, talkToSailor, false),
        },
        {
            type: 'npc_interaction',
            npcs: CUSTOMS_OFFICER,
            options: 'pay-fare',
            walkTo: true,
            handler: payFareTo(officersVoyage, talkToCustomsOfficer, true),
        },
        ...GANGPLANKS.map(plank => ({
            type: 'object_interaction',
            objectIds: plank.object,
            options: 'cross',
            walkTo: true,
            handler: cross(plank),
        })),
    ],
};
