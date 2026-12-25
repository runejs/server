import type { SkillWork } from '@engine/action/pipe/skill-turn.action';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Subject } from 'rxjs';
import { addRandomEvent, eventOver, expectEvents, turnBringsEvent } from './events';

/**
 * How often an event comes to somebody who trains: one in two hours to those who go about, one in an hour to those who stay where they are
 * (MR-27). Through the frame itself, tick by tick, with an event that is over in a minute.
 */
const mockWorld = { currentTick: 0, playerList: [] as unknown[], tickComplete: new Subject<void>(), globalInstance: {} };
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return mockWorld;
    },
}));
jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
jest.mock('@plugins/combat/core/combat-state', () => ({ isDying: () => false }));
jest.mock('@plugins/tutorial-island/progress', () => ({ inTutorial: () => false }));

const TICKS_AN_HOUR = 6000;
const LASTS = 100;
const HOURS = 1500;
/** Three to five times what chance alone makes of so many hours. */
const ABOUT = 0.1;

const player = {
    position: new Position(3200, 3200, 0),
    instance: mockWorld.globalInstance,
    savedMetadata: {},
    onLogout: () => () => undefined,
    lock: { locked: false, confined: false, has: () => false },
    delayManager: { isDelayed: () => false },
    interfaceState: { hasAnyOpen: () => false, hasModalOpen: () => false },
    tickQueue: {
        get currentTick() {
            return mockWorld.currentTick;
        },
    },
} as unknown as Player;

let came = 0;
let overAt = Number.POSITIVE_INFINITY;

/** So many events an hour, to one who takes a turn every so many ticks, if at all, and goes to the bank and back every so many, if ever. */
const anHour = ({ turnsEvery, walksEvery }: { turnsEvery?: number; walksEvery?: number }): number => {
    came = 0;
    for (let tick = 0; tick < HOURS * TICKS_AN_HOUR; tick++) {
        mockWorld.currentTick++;
        if (mockWorld.currentTick >= overAt) {
            overAt = Number.POSITIVE_INFINITY;
            eventOver(player);
        }
        if (walksEvery && tick % walksEvery === 0) {
            player.position.x = 3200 + ((tick / walksEvery) % 3) * 30;
        }
        if (turnsEvery && tick % turnsEvery === 0) {
            turnBringsEvent(player, { work: 'cooking' as SkillWork });
        }
        mockWorld.tickComplete.next();
    }
    return came / HOURS;
};

describe('a random event', () => {
    beforeAll(() => {
        seedRandom(27);
        addRandomEvent({
            key: 'test',
            general: true,
            begin: () => {
                came++;
                overAt = mockWorld.currentTick + LASTS;
                return true;
            },
        });
        mockWorld.playerList = [player];
        expectEvents(player);
    });
    afterAll(unseedRandom);

    it('comes once in an hour to one who trains where they stand', () => {
        expect(Math.abs(anHour({ turnsEvery: 4 }) - 1)).toBeLessThan(ABOUT);
    });

    it('comes once in two hours to one who goes to the bank and back', () => {
        expect(Math.abs(anHour({ turnsEvery: 4, walksEvery: 300 }) - 0.5)).toBeLessThan(ABOUT);
    });

    it('comes as often to one who trains at what offers it no turn', () => {
        expect(Math.abs(anHour({}) - 1)).toBeLessThan(ABOUT);
    });
});
