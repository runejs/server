import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import { SUMMONING_SEEN_VARBIT, WIZARDS_KILLED_VARBIT, demonSlayerVarps, setSummoningSeen, wizardKilled } from '../stages';
import { arisVision } from './aris-vision';
import { delrithSummoned } from './delrith';
import { INCANTATION_WORDS, ensureIncantation, spoken } from './incantation';

const playerWithQuest = () => {
    const metadata: Record<string, unknown> = {};
    return { getQuest: () => ({ metadata }), metadata } as never as { getQuest: () => { metadata: Record<string, unknown> } };
};

describe("Demon Slayer's incantation", () => {
    it("is the five words in an order of the player's own, made once and kept", () => {
        const player = playerWithQuest();
        const first = ensureIncantation(player as never, () => 0.3);
        expect([...first].sort()).toEqual([...INCANTATION_WORDS].sort());
        expect(ensureIncantation(player as never, () => 0.9)).toEqual(first);
    });

    it('differs between players', () => {
        const orders = new Set([0.1, 0.5, 0.9].map(seed => ensureIncantation(playerWithQuest() as never, () => seed).join(' ')));
        expect(orders.size).toBeGreaterThan(1);
    });

    it('is said a word at a time', () => {
        expect(spoken(['Aber', 'Gabindo', 'Purchai', 'Camerinthum', 'Carlem'])).toBe('Aber... Gabindo... Purchai... Camerinthum... Carlem');
    });
});

describe("Demon Slayer's summoning, once seen", () => {
    it('is kept with the quest in its two varbits, each wizard killed counted once, until the table is whole again', () => {
        const quest = { progress: 29, complete: false, metadata: {} };
        const sent: Record<number, number>[] = [];
        const player = {
            getQuest: () => quest,
            inventory: { has: () => false },
            bank: { has: () => false },
            sendQuestVarps: () =>
                sent.push(
                    Object.fromEntries(
                        demonSlayerVarps(quest as never, player as never).flatMap(each =>
                            'varbit' in each ? [[each.varbit, each.value]] : [],
                        ),
                    ),
                ),
        };
        setSummoningSeen(player as never, true);
        wizardKilled(player as never, 'rs:dark_wizard:4658');
        wizardKilled(player as never, 'rs:dark_wizard:4658');
        wizardKilled(player as never, 'rs:dark_wizard:4660');
        setSummoningSeen(player as never, false);
        expect(sent.map(bits => [bits[SUMMONING_SEEN_VARBIT], bits[WIZARDS_KILLED_VARBIT]])).toEqual([
            [1, 0],
            [1, 1],
            [1, 2],
            [0, 2],
        ]);
    });
});

describe("Demon Slayer's cutscenes", () => {
    it("play as written: Aris's vision with the player's incantation in Wally's mouth", () => {
        const vision = arisVision(['Purchai', 'Aber', 'Gabindo', 'Carlem', 'Camerinthum']);
        expect(cutsceneProblems(vision)).toEqual([]);
        const lines = vision.steps.flatMap(step => ('dialogue' in step ? step.dialogue.map(line => line.text) : []));
        expect(lines).toContain('Purchai... Aber... Gabindo... Carlem... Camerinthum!');
    });

    it('play as written: Delrith summoned', () => {
        expect(cutsceneProblems(delrithSummoned)).toEqual([]);
    });

    it('stand the four in the corners facing the middle, and raise Delrith facing south (cap1843 t10110, t10121)', () => {
        const facings = Object.fromEntries(Object.entries(delrithSummoned.actors ?? {}).map(([name, actor]) => [name, actor.face]));
        expect(facings).toEqual({ first: 'SOUTHEAST', second: 'SOUTHWEST', third: 'NORTHEAST', denath: 'NORTHWEST', delrith: 'SOUTH' });
    });

    it('have Denath run off as his last line comes up, the clock held while it is read (film of 25 December 2006)', () => {
        const { steps } = delrithSummoned;
        const line = steps.findIndex(step => 'dialogue' in step && step.dialogue[0].text === "I've got to get out of here...");
        const run = steps.findIndex(step => 'actor' in step && step.actor === 'denath' && step.run !== undefined);
        expect(run).toBeGreaterThan(-1);
        expect(run).toBeLessThan(line);
        expect(steps[run].at).toBe(steps[line].at);
        expect(steps.slice(run, line).some(step => 'dialogue' in step && step.dialogue[0].text.startsWith('Noo!'))).toBe(false);
    });

    it('stop the chanting as Denath laughs, not before (cap1843 t10129)', () => {
        const steps = delrithSummoned.steps;
        const laugh = steps.findIndex(step => 'dialogue' in step && step.dialogue[0].text.startsWith('Ha ha ha!'));
        const stops = steps.flatMap((step, index) => ('actor' in step && step.anim === null ? [index] : []));
        expect(stops).toHaveLength(4);
        expect(stops.every(index => index < laugh && steps[index].at === steps[laugh].at)).toBe(true);
        expect(stops.every(index => steps.slice(index + 1, laugh).every(step => !('dialogue' in step)))).toBe(true);
    });

    it('leave the player where they watch from: no step moves them', () => {
        expect(delrithSummoned.player?.at).toEqual({ x: 3225, y: 3375, level: 0 });
        expect(
            delrithSummoned.steps.some(step => 'actor' in step && step.actor === 'player' && (step.teleport || step.walk || step.run)),
        ).toBe(false);
    });
});
