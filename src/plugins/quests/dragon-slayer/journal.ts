import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import {
    ANTI_DRAGON_SHIELD,
    CRANDOR_MAP,
    type DragonState,
    MELZARS_MAP_PART,
    MINE_MAP_PART,
    Oracle,
    PLANKS_NEEDED,
    Stage,
    WORMBRAINS_MAP_PART,
    carries,
    ownsAnywhere,
    stateOf,
    toldEverything,
} from './stages';

/**
 * Lost City 377's dragon_journal.rs2, which its authors pieced together from 2005 and 2006 guides and old videos:
 * dark blue text with the names in dark red, the steps done struck through. Its hand-made line breaks are left to the
 * journal's own wrapping, so each of its paragraphs is one line here.
 */

// UNVERIFIED (CQ-50): all of it, for that reason, but the page of a player on Crandor who knows the secret wall, which is on film
// (LJvL-T55ujc, 12 November 2006): the two pages before it are shaped after it. A film of the others would settle them.

/** What the journal looks at besides the stage: the quest's state, the player's quest points and what they hold. */
export interface JournalView {
    state: DragonState;
    questPoints: number;
    /** Each map piece, or the whole map, carried. */
    melzarsPiece: boolean;
    minePiece: boolean;
    wormbrainsPiece: boolean;
    /** The anti-dragon shield carried, banked or worn. */
    ownsShield: boolean;
}

/** Quest points the Champions' Guild asks of a player. */
const GUILD_QUEST_POINTS = 32;

const guildmasterDone = done(`The Guildmaster of the Champions' Guild said his friend Oziach could help me with a Rune Plate mail body.`);
const oziachTask = `${red('Oziach')} will sell me ${red('Rune Plate Mail')} if I can prove myself worthy by killing the ${red('Dragon Elvarg')} who lives on ${red('Crandor')}`;
const whatIsNeeded = `To defeat the dragon I will need to find a ${red('map')} to Crandor, a ${red('ship')}, a ${red('captain')} to take me there and some kind of ${red('protection')} against the dragon's breath.`;
const backToOziach = `I should return to ${red('Oziach')} for more detailed instructions.`;
const boughtShipDone = done(`I bought a ship in Port Sarim called the Lady Lumbridge.`);
const needCaptain = `I still need to find a ${red('captain')} for my ship.`;
const nedAgreedDone = done(`Captain Ned from Draynor Village has agreed to sail the ship to Crandor for me.`);

const melzarsPieceDone = done(`I found the piece of the map that was hidden in Melzar's Maze.`);
const minePieceDone = done(`I found the piece of the map that was hidden in beneath Ice Mountain.`);
const wormbrainsPieceDone = done(`I found the piece of the map that the goblin, Wormbrain, stole.`);

/** What the map's lines come to once Ned has it: read off a page of 12 November 2006 (LJvL-T55ujc, 2:18). */
const wholeMap = [
    done(`I now had all three pieces of the map to Crandor.`),
    done(`I successfully got the first map piece from Melzar's Maze.`),
    done(`I retrieved the second map piece from the Dwarven Mines.`),
    done(`I got the third map piece from a Goblin called Wormbrain.`),
];
/** The last line of that page. */
const secretPassageDone = done(
    `Now that I have found the secret passage leading from Karamja to Crandor I don't need to worry about having a seaworthy ship or a captain fit to sail it anymore.`,
);

/** The Oracle's rhyme, each of its lines a line of the journal. */
const ORACLE_RHYME = [
    `I asked the ${red('Oracle')} about the lost map piece, and she told me the following rhyme:`,
    red(`The map's behind a door below,`),
    red(`but entering is rather tough.`),
    red(`This is what you need to know:`),
    red(`You must use the following stuff...`),
    red(`First, a drink used by a mage.`),
    red(`Next, some worm string, changed to sheet.`),
    red(`Then, a small crustacean cage.`),
    red(`Last, a bowl that's not seen heat.`),
];

/** `~ds_map_pieces`: each piece found, or where it is, until Ned has the map. */
export const mapPieces = (stage: number, view: JournalView): string[] => {
    return [
        view.melzarsPiece ? melzarsPieceDone : `One-third of the map is in ${red("Melzar's Maze")}, near\n${red('Rimmington')}.`,
        ...(view.minePiece
            ? [minePieceDone]
            : view.state.oracle === Oracle.spokenToOracle
              ? ORACLE_RHYME
              : [`One-third of the map is hidden, and only the ${red('Oracle')} on ${red('Ice Mountain')} will know where it is.`]),
        view.wormbrainsPiece
            ? wormbrainsPieceDone
            : `One-third of the map was stolen by a ${red('goblin')} from the ${red('Goblin Village')}.`,
    ];
};

/** `~ds_shield_check`. */
const shieldCheck = (view: JournalView): string =>
    view.ownsShield
        ? done(`The Duke of Lumbridge gave me an anti-dragonbreath shield.`)
        : `I should ask the ${red('Duke of Lumbridge')} for an ${red('anti-dragonbreath shield')}.`;

/** `~ds_ship_repairs`. */
const shipRepairs = (view: JournalView): string =>
    view.state.planks < PLANKS_NEEDED
        ? `My ship will need some repairs, using ${red('wooden planks')} and ${red('steel nails')}, before it is seaworthy again.`
        : done(`I have repaired my ship using wooden planks and steel nails.`);

/** The journal for a quest not started. */
export const notStartedJournal = (questPoints: number): string =>
    journal(
        `I can start this quest by speaking to the ${red('Guildmaster')} in the ${red("Champions' Guild")}, south-west of Varrock.`,
        `I will need to be able to defeat a ${red('level 83 dragon')}.`,
        questPoints < GUILD_QUEST_POINTS
            ? `To enter the Champions' Guild I need ${red('32 Quest Points')}.`
            : done(`To enter the Champions' Guild I need 32 Quest Points.`),
    );

/** The journal for a quest under way, by its stage (Lost City 377's varp value, 1 to 9). */
export const underWayJournal = (stage: number, view: JournalView): string => {
    const lines = [guildmasterDone];
    if (stage === Stage.spokenToGuildmaster) {
        lines.push(`I should speak to ${red('Oziach')}, who lives by the cliffs to the west of ${red('Edgeville')}.`);
        return journal(...lines);
    }
    lines.push(oziachTask);
    const told = toldEverything(view.state);
    if (stage === Stage.spokenToOziach) {
        lines.push(
            ...(told
                ? [
                      whatIsNeeded,
                      ...mapPieces(stage, view),
                      shieldCheck(view),
                      `I should see if there is a ${red('ship')} for sale in ${red('Port Sarim')}.`,
                  ]
                : [backToOziach]),
        );
    } else if (stage === Stage.boughtShip) {
        lines.push(
            ...(told
                ? [whatIsNeeded, ...mapPieces(stage, view), shieldCheck(view), boughtShipDone, shipRepairs(view), needCaptain]
                : [backToOziach]),
        );
    } else if (stage === Stage.repairedShip) {
        lines.push(whatIsNeeded, ...mapPieces(stage, view), shieldCheck(view), boughtShipDone, shipRepairs(view), needCaptain);
    } else if (stage === Stage.nedGivenMap) {
        return journal(
            oziachTask,
            ...wholeMap,
            boughtShipDone,
            nedAgreedDone,
            `Now I should go to my ship in ${red('Port Sarim')} and set sail for ${red('Crandor')}!`,
        );
    } else if (stage === Stage.sailedToCrandor) {
        return view.state.knowsTheWall
            ? journal(oziachTask, ...wholeMap, secretPassageDone)
            : journal(oziachTask, ...wholeMap, shipRepairs(view), nedAgreedDone);
    }
    return journal(...lines);
};

export const COMPLETE_JOURNAL = journal(
    guildmasterDone,
    done(`Oziach would sell me Rune Plate Mail if I could prove myself worthy by killing the Dragon Elvarg who lives on Crandor`),
    ...wholeMap,
    '',
    boughtShipDone,
    done(`Captain Ned from Draynor Village had agreed to sail the ship to Crandor for me.`),
    '',
    done(
        `My ship crash landed on Crandor, but luckily for me after defeating Elvarg I could use the secret passage leading to Karamja and make my way back home triumphant.`,
    ),
    '',
    done(`Now I had proved myself worthy by killing Elvarg, Oziach agreed to sell me Rune Plate, the armour of heroes!`),
    '',
    QUEST_COMPLETE,
);

export const viewOf = (player: Player): JournalView => {
    const wholeMap = carries(player, CRANDOR_MAP);
    return {
        state: stateOf(player),
        questPoints: player.getQuestPoints(),
        melzarsPiece: wholeMap || carries(player, MELZARS_MAP_PART),
        minePiece: wholeMap || carries(player, MINE_MAP_PART),
        wormbrainsPiece: wholeMap || carries(player, WORMBRAINS_MAP_PART),
        ownsShield: ownsAnywhere(player, ANTI_DRAGON_SHIELD),
    };
};

const underWay = (stage: number) => (player: Player) => underWayJournal(stage, viewOf(player));

export const DRAGON_SLAYER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) => notStartedJournal(player.getQuestPoints()),
    [Stage.spokenToGuildmaster]: underWay(Stage.spokenToGuildmaster),
    [Stage.spokenToOziach]: underWay(Stage.spokenToOziach),
    [Stage.boughtShip]: underWay(Stage.boughtShip),
    [Stage.repairedShip]: underWay(Stage.repairedShip),
    [Stage.nedGivenMap]: underWay(Stage.nedGivenMap),
    [Stage.sailedToCrandor]: underWay(Stage.sailedToCrandor),
    complete: COMPLETE_JOURNAL,
};
