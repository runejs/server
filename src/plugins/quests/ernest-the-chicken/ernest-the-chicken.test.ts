import { PlayerQuest } from '@engine/config/quest-config';
import { cutsceneProblems, stageBounds } from '@engine/world/actor/player/cutscene/problems';
import { Position } from '@engine/world/position';
import { machineCutscene } from './cutscenes';
import { acrossDoor } from './maze';
import { DOORS, type Lever, Stage, doorOpens, ernestVarps, leversDown } from './stages';

/** The doors a set of levers opens, by 2004scape's names. */
const openWith = (...down: Lever[]): string[] => DOORS.filter(door => doorOpens(door.id, leversDown(...down))).map(door => door.name);

/**
 * The rooms of the maze in the 435 map, and the doors between them by 2004scape's names: the east column (1 and 4)
 * is one room, and so is the big south room (7 and 8) with the ladder, levers A and B. The oil can is in 9.
 */
const DOOR_ROOMS: { [name: string]: [string, string] } = {
    '1to2': ['14', '2'],
    '2to3': ['2', '3'],
    '4to5': ['14', '5'],
    '5to6': ['5', '6'],
    '8to9': ['78', '9'],
    '2to5': ['2', '5'],
    '3to6': ['3', '6'],
    '4to7': ['14', '78'],
    '5to8': ['5', '78'],
};
const LEVER_ROOMS: { [lever in Lever]: string } = { A: '78', B: '78', C: '14', D: '14', E: '3', F: '3' };

describe('Ernest the Chicken', () => {
    it('opens the maze doors by 2004scape’s truth table', () => {
        expect(openWith()).toEqual([]);
        expect(openWith('A', 'B')).toEqual(['4to7']);
        expect(openWith('A', 'B', 'D')).toEqual(['4to5', '5to6', '5to8']);
        expect(openWith('D')).toEqual(['5to6', '3to6', '5to8']);
        expect(openWith('D', 'E', 'F')).toEqual(['1to2', '2to3', '5to6', '5to8']);
        expect(openWith('C', 'D', 'F')).toEqual(['2to3', '5to6', '8to9', '2to5', '5to8']);
        expect(openWith('F')).toEqual(['8to9']);
    });

    it('lets the OSRS wiki’s walkthrough through the maze to the oil can, door by door', () => {
        // Each step: a lever pulled (in its room), or a door taken from where the player is
        const steps: (Lever | string)[] = [
            'B',
            'A',
            '4to7',
            'D',
            '4to5',
            '5to8',
            'B',
            'A',
            '5to8',
            '5to6',
            '3to6',
            'E',
            'F',
            '2to3',
            '1to2',
            'C',
            '1to2',
            '2to3',
            'E',
            '2to3',
            '2to5',
            '5to8',
            '8to9',
        ];
        let room = '78';
        let levers = 0;
        for (const step of steps) {
            if (step.length === 1) {
                expect([step, LEVER_ROOMS[step as Lever]]).toEqual([step, room]);
                levers ^= leversDown(step as Lever);
                continue;
            }
            const door = DOORS.find(each => each.name === step)!;
            expect([step, doorOpens(door.id, levers)]).toEqual([step, true]);
            const [a, b] = DOOR_ROOMS[step];
            expect([a, b]).toContain(room);
            room = room === a ? b : a;
        }
        expect(room).toBe('9');
    });

    it('sends its stage as varp 32, 3 once it is done, when the chicken of multi-NPC 3290 is gone', () => {
        const quest = new PlayerQuest('rs:ernest_the_chicken');
        const sent = () => ernestVarps(quest, null as never).find(value => 'varp' in value && value.varp === 32)?.value;
        expect(sent()).toBe(0);
        quest.progress = Stage.spokenToOddenstein;
        expect(sent()).toBe(2);
        quest.progress = 'complete';
        quest.complete = true;
        expect(sent()).toBe(3);
    });

    it('shows the levers in varp 33’s bits 1-6 and the doors they open in varp 668’s bits 0-8', () => {
        const quest = new PlayerQuest('rs:ernest_the_chicken');
        expect(ernestVarps(quest, undefined as never).every(value => value.value === 0)).toBe(true);
        quest.metadata.levers = leversDown('A', 'B');
        const values = ernestVarps(quest, undefined as never);
        expect(values.slice(0, 6)).toEqual([
            { varbit: 1788, value: 1 },
            { varbit: 1789, value: 1 },
            { varbit: 1790, value: 0 },
            { varbit: 1791, value: 0 },
            { varbit: 1792, value: 0 },
            { varbit: 1793, value: 0 },
        ]);
        // Only 4to7, door 144: bit 7 of varp 668
        expect(values.slice(6).filter(value => value.value === 1)).toEqual([{ varbit: 1801, value: 1 }]);
    });

    it('walks the player across a maze door’s tile, west-east or south-north by its rotation', () => {
        const westFacing = { x: 3100, y: 9755, level: 0, orientation: 0 };
        expect(acrossDoor(westFacing, new Position(3101, 9755, 0))).toEqual(new Position(3099, 9755, 0));
        expect(acrossDoor(westFacing, new Position(3099, 9755, 0))).toEqual(new Position(3101, 9755, 0));
        const southFacing = { x: 3108, y: 9758, level: 0, orientation: 3 };
        expect(acrossDoor(southFacing, new Position(3108, 9757, 0))).toEqual(new Position(3108, 9759, 0));
        expect(acrossDoor(southFacing, new Position(3108, 9759, 0))).toEqual(new Position(3108, 9757, 0));
    });

    it.each([true, false])('has a machine cutscene with no problems (male: %s), in Oddenstein’s room', male => {
        const cutscene = machineCutscene(male);
        expect(cutsceneProblems(cutscene)).toEqual([]);
        expect(stageBounds(cutscene)).toMatchObject({ level: 2 });
    });
});
