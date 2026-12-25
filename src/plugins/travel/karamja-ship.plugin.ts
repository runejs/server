import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isBoundForCrandor, paysFareToKaramja, worksAtThePlantation } from '@plugins/quests/f2p-quest-states';
import { coinsHeld, payCoins, takeItems } from './fare';
import { type Gangplank, TO_ARDOUGNE, TO_BRIMHAVEN, TO_KARAMJA, TO_PORT_SARIM, type Voyage, gangplankHooks, setSail } from './ship';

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

const PORT_SARIMS = ['rs:captain_tobias', 'rs:seaman_lorris', 'rs:seaman_thresnor'];
/** At Ardougne, who says what the sailors say, of Brimhaven (Lost City 377's captain_barnaby.rs2). */
const CAPTAIN_BARNABY = ['rs:captain_barnaby', 'rs:captain_barnaby:4974'];
const SAILORS = [...PORT_SARIMS, ...CAPTAIN_BARNABY];
const CUSTOMS_OFFICER = 'rs:customs_officer';

/** Short of the fare, in the OSRS wiki's words (Lost City's add "actually"; the wiki ranks first). */
const NOT_ENOUGH = "Oh dear, I don't seem to have enough money.";

/** "Ok." or "Yes please.", then the fare, or not enough money. True when paid. */
const payFare = async (player: Player): Promise<boolean> => {
    if (coinsHeld(player) < FARE) {
        await dialogue([player], [player => [SAD, NOT_ENOUGH]]);
        return false;
    }
    payCoins(player, FARE);
    return true;
};

/**
 * Where a customs officer's ship sails: from Brimhaven (west of x 2815) to Ardougne, from Musa Point to Port Sarim
 * (Lost City 377's customs_officer.rs2).
 */
const officersVoyage = (officer: Npc): Voyage => (officer.position.x < 2815 ? TO_ARDOUGNE : TO_PORT_SARIM);

/** Where a sailor's ship sails: Captain Barnaby's from Ardougne (west of x 2815) to Brimhaven. */
const sailorsVoyage = (sailor: Npc): Voyage => (sailor.position.x < 2815 ? TO_BRIMHAVEN : TO_KARAMJA);

/**
 * One line however it is paid, to a sailor or to the officer: videos of 15 May 2007 (SInMQzx1K1I, 1:29 and 3:25) and 18 November 2007
 * (vR0OxHCkSeg, 0:51). Lost City 377 has the sailors' in two.
 */
const PAID = 'You pay 30 coins and board the ship.';

/**
 * Pay-fare, the 435's third option on the sailors and the customs officer (OSRS's, since May 2006): no dialogue and
 * no search, the fare paid and the ship boarded at once, as an OSRS recording shows it (rune-js-research, rsprox
 * 1434). It is a reward of Pirate's Treasure (the RuneScape wiki, 13 Dec 2007; OSRS too). Before it, one is told so and is
 * talked to all the same: the officer from "Can I help you?", a sailor from the price.
 */
// UNVERIFIED (CW-10): what it does before the quest is on films of 18 November 2007 (vR0OxHCkSeg, 0:48) and of the game of August
// 2007 (Gk55SKrpRGE, 0:49 and 4:00), and on none before our cache. That a sailor's Pay-fare short of the fare is answered as his
// talk is, that the officer does not search for rum (the recorded player carried none), and that Captain Barnaby's is as the
// sailors' have no source. A 2006-07 video of each would settle it.
const ONLY_AFTER = `You may only use the Pay-fare option after completing Pirate's Treasure.`;
const payFareTo =
    (voyage: (npc: Npc) => Voyage, talk: (player: Player, npc: Npc) => Promise<void>, officer: boolean): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        if (!paysFareToKaramja(player)) {
            player.sendMessage(ONLY_AFTER);
            await talk(player, npc);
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
        await setSail(player, voyage(npc), PAID);
    };

/** What a sailor says of the trip, and "Yes please." or not. */
const offerTrip = async (player: Player, npc: Npc, offer: DialogueTree): Promise<void> => {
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
            ...offer,
            options => [
                ...toCrandor,
                'Yes please.',
                [player => [HAPPY, 'Yes please.'], execute(() => (going = true))],
                'No, thank you.',
                [player => [NEUTRAL, 'No, thank you.']],
            ],
        ],
    );
    if (finished && going && (await payFare(player))) {
        await setSail(player, sailorsVoyage(npc), PAID);
    }
};

const talkToSailor: npcInteractionActionHandler = ({ player, npc }) =>
    offerTrip(player, npc, [
        sailor => [QUIZ, `Do you want to go on a trip to ${sailorsVoyage(npc).place}?`],
        sailor => [NEUTRAL, 'The trip will cost you 30 coins.'],
    ]);

/** A sailor's Pay-fare before Pirate's Treasure is done. */
const sailorNamesPrice = (player: Player, npc: Npc): Promise<void> =>
    offerTrip(player, npc, [sailor => [NEUTRAL, `The trip to ${sailorsVoyage(npc).place} will cost you 30 coins.`]]);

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

const officersTalk = async (player: Player, officer: Npc): Promise<void> => {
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
                        // UNVERIFIED (SA-4): these two, Lost City 377's; OSRS's transcript comes back to all three. A video of
                        // 2005-07 would settle it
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
        await setSail(player, officersVoyage(officer), PAID);
    }
};

const talkToCustomsOfficer: npcInteractionActionHandler = ({ player, npc }) => officersTalk(player, npc);

/** The ships' gangplanks, as Lost City 377's gangplank.rs2 moves the player over them (ship.ts). */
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

export default {
    pluginId: 'rs:karamja_ship',
    hooks: [
        { type: 'npc_interaction', npcs: SAILORS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToSailor },
        {
            type: 'npc_interaction',
            npcs: CUSTOMS_OFFICER,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToCustomsOfficer,
        },
        {
            type: 'npc_interaction',
            npcs: SAILORS,
            options: 'pay-fare',
            walkTo: true,
            handler: payFareTo(sailorsVoyage, sailorNamesPrice, false),
        },
        {
            type: 'npc_interaction',
            npcs: CUSTOMS_OFFICER,
            options: 'pay-fare',
            walkTo: true,
            handler: payFareTo(officersVoyage, officersTalk, true),
        },
        ...gangplankHooks(GANGPLANKS),
    ],
};
