import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { skillDetails } from '@engine/world/actor/skills';
import { dealDamage } from '@plugins/combat/core/hits';
import { foodEffects } from './food-effects';

jest.mock('@engine/util/rng', () => ({ ...jest.requireActual('@engine/util/rng'), randomBetween: jest.fn() }));
jest.mock('@plugins/combat/core/hits', () => ({ dealDamage: jest.fn() }));

const NAMES = skillDetails.flatMap(detail => (detail ? [detail.name] : []));
const [DODGY, VERY_DODGY] = [31, 32];

/** Eats one that turns out so, and whose harm falls on the skill at this place of those it may fall on. */
const eats = (kebab: 'kebab' | 'super kebab', roll: number, place: number, level = 50) => {
    const skills = Object.fromEntries(NAMES.map(name => [name.toLowerCase(), { level, levelForExp: 50, exp: 0 }]));
    const told: string[] = [];
    const player = {
        skills: { ...skills, getSkillId: () => 0 },
        sendMessage: (line: string) => told.push(line),
        outgoingPackets: { updateSkill: jest.fn() },
    } as unknown as Player;
    (dealDamage as jest.Mock).mockClear();
    (randomBetween as jest.Mock).mockReturnValueOnce(roll).mockReturnValueOnce(place);
    foodEffects[kebab](player);
    const lowered = Object.keys(skills).filter(name => skills[name].level < level);
    return { told, lowered, wounds: (dealDamage as jest.Mock).mock.calls.map(([, { damage }]) => damage) };
};

describe('a bad kebab', () => {
    const onHitpoints = NAMES.indexOf('Hitpoints');

    it('wounds by three or four where its harm falls on hitpoints, as until July 2007', () => {
        expect(eats('kebab', DODGY, onHitpoints)).toEqual({
            told: [
                'You eat the kebab.',
                'That tasted a bit dodgy. You feel a bit ill.',
                'Eating the kebab has damaged your Hitpoints stat.',
            ],
            lowered: [],
            wounds: [3],
        });
        const { lowered, wounds } = eats('kebab', VERY_DODGY, onHitpoints);
        expect([lowered.sort(), wounds]).toEqual([['attack', 'defence', 'strength'], [4]]);
    });

    it('lowers another skill without a wound, and leaves alone what is no more than two', () => {
        const { lowered, wounds } = eats('kebab', DODGY, NAMES.indexOf('Mining'));
        expect([lowered, wounds]).toEqual([['mining'], []]);
        expect(eats('kebab', DODGY, onHitpoints, 2).wounds).toEqual([]);
    });

    it('is no wound when it was an extra-hot one, whatever its harm falls on', () => {
        for (let place = 0; place < NAMES.length - 1; place++) {
            expect(eats('super kebab', VERY_DODGY, place).wounds).toEqual([]);
        }
    });
});
