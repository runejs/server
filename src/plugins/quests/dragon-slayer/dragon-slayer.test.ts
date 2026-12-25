import type { ItemDetails } from '@engine/config/item-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { flushPromises } from '@engine/world/actor/utils/_testing';
import { Position } from '@engine/world/position';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { rememberAttack } from '@plugins/combat/core/combat-state';
import { ANSWERS } from '@plugins/npcs/barbarian-village/oracle-wisdom';
import { REFUSAL, heroesArmourRule } from './armour';
import { elvargDying } from './crandor';
import { DOOR_ITEMS } from './dwarven-mine';
import { COMPLETE_JOURNAL, type JournalView, notStartedJournal, underWayJournal } from './journal';
import { HoldLevel, holdLevelFor, ownsTheShip } from './lady-lumbridge';
import { KEY_DROPS } from './melzars-maze';
import { DRAGON_COMPLETE, type DragonState, Oracle, Stage, gettingMapParts, toldEverything, varpOf } from './stages';

jest.mock('@engine/world/task', () => ({ schedule: jest.fn(() => Promise.resolve()) }));

/** The journal's text without its colours. */
const plain = (text: string): string => text.replace(/<\/?(col|str)[^>]*>/g, '');

const state = (changes: Partial<DragonState> = {}): DragonState => ({
    oracle: Oracle.unknown,
    knowsAboutShield: false,
    knowsAboutGoblin: false,
    knowsTheWall: false,
    nedHired: false,
    planks: 0,
    ...changes,
});

const view = (changes: Partial<JournalView> = {}, stateChanges: Partial<DragonState> = {}): JournalView => ({
    state: state(stateChanges),
    questPoints: 40,
    melzarsPiece: false,
    minePiece: false,
    wormbrainsPiece: false,
    ownsShield: false,
    ...changes,
});

const toldAll = { oracle: Oracle.knowsAboutOracle, knowsAboutShield: true, knowsAboutGoblin: true };

describe('Dragon Slayer', () => {
    it("keeps Lost City 377's dragonquest varp values for its stages", () => {
        expect(Stage).toEqual({
            notStarted: 0,
            spokenToGuildmaster: 1,
            spokenToOziach: 2,
            boughtShip: 3,
            repairedShip: 7,
            nedGivenMap: 8,
            sailedToCrandor: 9,
        });
        expect(DRAGON_COMPLETE).toBe(10);
        expect(varpOf('complete')).toBe(10);
        expect(Oracle).toEqual({ unknown: 0, knowsAboutOracle: 1, spokenToOracle: 2, throughTheDoor: 3 });
    });

    it('has the map pieces sought from Oziach until Ned has the map', () => {
        expect([0, 1, 2, 3, 7, 8, 9, 10].filter(gettingMapParts)).toEqual([2, 3, 7]);
    });

    it("wants all three of Oziach's answers before the journal lists what is needed", () => {
        expect(toldEverything(state(toldAll))).toBe(true);
        expect(toldEverything(state({ ...toldAll, knowsAboutGoblin: false }))).toBe(false);
        expect(toldEverything(state({ ...toldAll, oracle: Oracle.unknown }))).toBe(false);
    });

    describe('journal', () => {
        it('says where to start, and strikes the quest points through once the player has them', () => {
            const short = plain(notStartedJournal(31));
            expect(short).toContain(
                "I can start this quest by speaking to the Guildmaster in the Champions' Guild, south-west of Varrock.",
            );
            expect(short).toContain('I will need to be able to defeat a level 83 dragon.');
            expect(notStartedJournal(31)).not.toContain('<str>To enter');
            expect(notStartedJournal(32)).toContain("<str>To enter the Champions' Guild I need 32 Quest Points.</str>");
        });

        it('sends the player to Oziach, and back to him until he has told all three things', () => {
            expect(plain(underWayJournal(Stage.spokenToGuildmaster, view()))).toContain(
                'I should speak to Oziach, who lives by the cliffs to the west of Edgeville.',
            );
            const partly = plain(underWayJournal(Stage.spokenToOziach, view({}, { knowsAboutShield: true })));
            expect(partly).toContain('Oziach will sell me Rune Plate Mail if I can prove myself worthy');
            expect(partly).toContain('I should return to Oziach for more detailed instructions.');
        });

        it("lists the pieces, the Oracle's rhyme once she has said it, the shield and the ship", () => {
            const text = plain(
                underWayJournal(Stage.spokenToOziach, view({ melzarsPiece: true }, { ...toldAll, oracle: Oracle.spokenToOracle })),
            );
            expect(text).toContain("I found the piece of the map that was hidden in Melzar's Maze.");
            expect(text).toContain('First, a drink used by a mage.');
            expect(text).toContain("Last, a bowl that's not seen heat.");
            expect(text).toContain('One-third of the map was stolen by a goblin from the Goblin Village.');
            // Broken by hand, as on the page (3eX72hQ7-PU, 2013, 12:12)
            expect(plain(underWayJournal(Stage.spokenToOziach, view({}, toldAll)))).toContain(
                "One-third of the map is in Melzar's Maze, near\nRimmington.",
            );
            expect(text).toContain('I should ask the Duke of Lumbridge for an anti-dragonbreath shield.');
            expect(text).toContain('I should see if there is a ship for sale in Port Sarim.');
        });

        it('has the ship bought, patched, and Ned agreed in turn', () => {
            const bought = plain(underWayJournal(Stage.boughtShip, view({ ownsShield: true }, { ...toldAll, planks: 2 })));
            expect(bought).toContain('The Duke of Lumbridge gave me an anti-dragonbreath shield.');
            expect(bought).toContain('My ship will need some repairs, using wooden planks and steel nails, before it is seaworthy again.');
            expect(bought).toContain('I still need to find a captain for my ship.');
            const repaired = plain(underWayJournal(Stage.repairedShip, view({}, { ...toldAll, planks: 3 })));
            expect(repaired).toContain('I have repaired my ship using wooden planks and steel nails.');
            const mapGiven = plain(underWayJournal(Stage.nedGivenMap, view({}, { planks: 3 })));
            expect(mapGiven).toContain('I now had all three pieces of the map to Crandor.');
            expect(mapGiven).toContain('Now I should go to my ship in Port Sarim and set sail for Crandor!');
        });

        it('on Crandor, has the secret passage replace the ship once found', () => {
            expect(plain(underWayJournal(Stage.sailedToCrandor, view()))).toContain('Captain Ned from Draynor Village has agreed');
            // The whole page, as a video of 12 November 2006 has it (LJvL-T55ujc, 2:18)
            const page = underWayJournal(Stage.sailedToCrandor, view({ ownsShield: true }, { knowsTheWall: true }));
            const struck = [
                'I now had all three pieces of the map to Crandor.',
                "I successfully got the first map piece from Melzar's Maze.",
                'I retrieved the second map piece from the Dwarven Mines.',
                'I got the third map piece from a Goblin called Wormbrain.',
                "Now that I have found the secret passage leading from Karamja to Crandor I don't need to worry about having a seaworthy ship or a captain fit to sail it anymore.",
            ];
            expect(plain(page)).toBe(
                [
                    'Oziach will sell me Rune Plate Mail if I can prove myself worthy by killing the Dragon Elvarg who lives on Crandor',
                    ...struck,
                ].join('\n'),
            );
            struck.forEach(line => expect(page).toContain(`<str>${line}</str>`));
        });

        it('ends struck through, with QUEST COMPLETE!', () => {
            expect(plain(COMPLETE_JOURNAL)).toContain('Oziach agreed to sell me Rune Plate, the armour of heroes!');
            expect(COMPLETE_JOURNAL).toContain('QUEST COMPLETE!');
        });
    });

    describe("Elvarg's death", () => {
        const slayer = (username: string) => {
            const { actor } = createCombatActor('player');
            const quest = { progress: Stage.sailedToCrandor as number | 'complete', complete: false, metadata: {} };
            const setQuestProgress = jest.fn();
            return Object.assign(actor, {
                username,
                getQuest: () => quest,
                sendQuestVarps: jest.fn(),
                position: new Position(2846, 9636, 0),
                onLogout: () => () => undefined,
                setQuestProgress,
            }) as unknown as Player & { setQuestProgress: jest.Mock };
        };
        const dies = async (npc: Npc, killer: Player): Promise<void> => {
            await elvargDying({ npc, killer, damageLog: new Map(), fallsIn: 1 });
            await flushPromises();
        };

        it('ends the quest for who hurt her most and hit her last, though another swings at her as she falls', async () => {
            const npc = createCombatActor('npc').actor as unknown as Npc;
            const [killer, other] = [slayer('one'), slayer('other')];
            rememberAttack(npc, other, 5);
            rememberAttack(npc, killer, 75);
            // A miss, or an arrow still in the air
            rememberAttack(npc, other);
            const waits = jest.spyOn(killer.tickQueue, 'requestTicks').mockResolvedValue(undefined);
            await dies(npc, killer);
            // In the slayer's own turn, so that the scroll is seen before a skeleton outside strikes
            expect(waits).toHaveBeenCalledWith({ ticks: 3 });
            expect(killer.setQuestProgress).toHaveBeenCalledWith('rs:dragon_slayer', 'complete');
        });

        it('ends it for nobody when another hit her last', async () => {
            const npc = createCombatActor('npc').actor as unknown as Npc;
            const [killer, other] = [slayer('one'), slayer('other')];
            rememberAttack(npc, killer, 75);
            rememberAttack(npc, other, 5);
            await dies(npc, killer);
            expect(killer.setQuestProgress).not.toHaveBeenCalled();
        });
    });

    it('takes the player into the hold that fits: holed, patched, or with Ned aboard', () => {
        expect(holdLevelFor(Stage.boughtShip, 2, true)).toBe(HoldLevel.holed);
        expect(holdLevelFor(Stage.repairedShip, 3, true)).toBe(HoldLevel.patched);
        expect(holdLevelFor(Stage.nedGivenMap, 3, false)).toBe(HoldLevel.patched);
        expect(holdLevelFor(Stage.nedGivenMap, 3, true)).toBe(HoldLevel.readyToSail);
        expect(holdLevelFor(Stage.sailedToCrandor, 3, true)).toBe(HoldLevel.readyToSail);
        expect(holdLevelFor(Stage.sailedToCrandor, 0, true)).toBe(HoldLevel.holed);
    });

    it('lets the owner on board from buying the ship until the dragon is dead', () => {
        expect([0, 1, 2, 3, 7, 8, 9, 10].filter(ownsTheShip)).toEqual([3, 7, 8, 9]);
    });

    it("drops each maze creature's key, and the magic door takes the Oracle's four things", () => {
        expect(KEY_DROPS).toEqual({
            'rs:giant_rat:748': 'rs:key:1543',
            'rs:ghost:749': 'rs:key:1544',
            'rs:skeleton:750': 'rs:key:1545',
            'rs:zombie:751': 'rs:key:1546',
            'rs:melzar_the_mad': 'rs:key:1547',
            'rs:lesser_demon:752': 'rs:key:1548',
        });
        expect([...DOOR_ITEMS].sort()).toEqual(['rs:lobster_pot', 'rs:silk', 'rs:unfired_bowl', 'rs:wizards_mind_bomb']);
    });

    it('has the Oracle say one of thirty things', () => {
        expect(ANSWERS).toHaveLength(30);
    });

    describe('the armour of heroes', () => {
        const player = (complete: boolean) => ({ hasQuestRequirement: () => complete }) as unknown as Player;
        const item = (key: string, quests?: Record<string, string>) =>
            ({ key, equipmentData: quests ? { requirements: { quests } } : {} }) as unknown as ItemDetails;

        it('refuses the rune platebody and the green dragonhide body until the quest is complete', () => {
            expect(heroesArmourRule(player(false), item('rs:rune_platebody'))).toEqual(REFUSAL);
            expect(heroesArmourRule(player(false), item('rs:green_d_hide_body'))).toEqual(REFUSAL);
            expect(heroesArmourRule(player(true), item('rs:rune_platebody'))).toBeUndefined();
        });

        it('leaves other armour be, and the god platebodies to their own configs', () => {
            expect(heroesArmourRule(player(false), item('rs:rune_chainbody'))).toBeUndefined();
            expect(heroesArmourRule(player(false), item('rs:guthix_platebody', { 'rs:dragon_slayer': 'complete' }))).toBeUndefined();
        });
    });
});
