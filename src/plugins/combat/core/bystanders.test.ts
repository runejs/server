import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import { bystanders } from './bystanders';
import { setFightGround, strikeFirst } from './pvp-terms';
import { skull } from './skull';

jest.mock('@engine/world', () => ({ activeWorld: { findNearbyPlayers: jest.fn(), findNearbyNpcs: jest.fn(() => []) } }));
jest.mock('./skull', () => ({ skull: jest.fn() }));

// A multi-way zone of the Wilderness, the agility course, and a street in Lumbridge
const MULTIWAY = new Position(2986, 3914, 0);
const TOWN = new Position(3222, 3218, 0);

const at = (position: Position): Player => {
    const { actor } = createCombatActor('player');
    return Object.assign(actor, { position: position.copy(), instance: { instanceId: 'world' } }) as unknown as Player;
};
const near = (...players: Player[]): void => {
    (activeWorld.findNearbyPlayers as jest.Mock).mockReturnValue(players);
};

describe('whom an attack that spreads strikes besides its target', () => {
    afterEach(() => setFightGround('test', () => undefined));

    it('is every other player one might have attacked, in the Wilderness', () => {
        const [attacker, target, other] = [at(MULTIWAY), at(MULTIWAY), at(MULTIWAY)];
        near(attacker, target, other);
        expect(bystanders(attacker, target, target.position, 3, 'magic')).toEqual([other]);
    });

    it('is nobody in a town, and nothing is said of it', () => {
        const [attacker, target, other] = [at(TOWN), at(TOWN), at(TOWN)];
        near(attacker, target, other);
        expect(bystanders(attacker, target, target.position, 3, 'magic')).toEqual([]);
        expect(attacker.sendMessage).not.toHaveBeenCalled();
    });

    it('goes by a place of its own terms, where nobody is skulled for it', () => {
        const [attacker, target, foe, onlooker] = [at(TOWN), at(TOWN), at(TOWN), at(TOWN)];
        near(attacker, target, foe, onlooker);
        setFightGround('test', (_, other) => (other === onlooker ? { refusal: 'No.' } : { allowed: true }));
        expect(bystanders(attacker, target, target.position, 3, 'melee')).toEqual([foe]);
        expect(attacker.sendMessage).not.toHaveBeenCalled();
        strikeFirst(attacker, foe, 'melee');
        expect(skull).not.toHaveBeenCalled();
    });

    it('skulls one who strikes a bystander unprovoked in the Wilderness', () => {
        strikeFirst(at(MULTIWAY), at(MULTIWAY), 'magic');
        expect(skull).toHaveBeenCalledTimes(1);
    });
});
