import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SeededRandomSource } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { loadPlayerSave, savePlayerData } from '@engine/world/actor/player/player-data';
import { breweries, breweryAt, brewsOn, ferments } from '@plugins/skills/brewing/brewery';
import { binOf, bins, hasRotted, putInto, shut } from './bins';
import { type Farm, type Kind, clear, crops, isGrown, kinds, passTime, patchOf, places, plant, stageEnds } from './farm';

/**
 * A farm goes by the real clock, in a world that is not always there: the server is started anew at every release, its players come and go,
 * and the year turns. None of it may cost a crop anything, nor give it anything.
 */
const mockConfig = { playerSavePath: '' };
jest.mock('@server/game/game-server', () => ({
    get serverConfig() {
        return mockConfig;
    },
}));

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Half an hour to midnight on New Year's Eve, and not on any stage's end. */
const NEW_YEARS_EVE = Date.UTC(2026, 11, 31, 23, 30, 7);
const SUMMER = Date.UTC(2026, 6, 11, 9, 41, 7);
/** So often a player's patches are looked over while they are there. */
const LOOKED_OVER = 6 * SECOND;
const NEVER_ILL = () => 0.999;

const [BIN] = [...bins.keys()];
const [{ vat: VAT }] = breweries;

const cropOf = (kind: Kind): string => [...crops].find(([, crop]) => crop.kind === kind)![0];

/** Every patch there is, with something growing on it, a bin that rots and a vat that ferments; and one patch only cleared. */
const everything = (at: number): Farm => {
    const farm: Farm = { early: 13, patches: {} };
    for (const { object, kind } of places.values()) {
        clear(farm, object, at);
        plant(farm, object, cropOf(kind), at);
    }
    const [bare] = places.keys();
    clear(farm, bare, at);
    putInto(farm, BIN, 'rs:weeds');
    shut(farm, BIN, at, () => 0.5);
    breweryAt(farm, VAT).vat = { step: 'hops', brew: 1 };
    ferments(farm, VAT, at);
    return farm;
};

/** Lets it be looked over as often as this until then. The patches and the vat have dice of their own, that each may be told by itself. */
const goesBy = (
    farm: Farm,
    from: number,
    until: number,
    every: number,
    seed: number,
    between: (farm: Farm) => Farm = same => same,
): Farm => {
    const [patches, vat] = [new SeededRandomSource(seed), new SeededRandomSource(seed + 1)];
    let now = from;
    let current = farm;
    while (now < until) {
        now = Math.min(now + every, until);
        current = between(current);
        passTime(current, now, () => patches.next());
        brewsOn(current, now, () => vat.next());
    }
    return current;
};

describe('a farm, when the server is started anew', () => {
    beforeAll(() => {
        mockConfig.playerSavePath = mkdtempSync(join(tmpdir(), 'runejs-farm-'));
    });
    afterAll(() => rmSync(mockConfig.playerSavePath, { recursive: true }));

    /** Through the file a player is saved in and back, as at a logout and the login after it. */
    const savedAndLoaded = (farm: Farm): Farm => {
        const holds = { items: [] };
        const player = {
            username: 'farmer',
            passwordHash: '',
            savedPosition: { x: 3052, y: 3304, level: 0 },
            loginDate: new Date(SUMMER),
            lastAddress: '',
            rights: 0,
            inventory: holds,
            bank: holds,
            equipment: holds,
            skills: { values: [] },
            settings: {},
            social: { friends: new Set(), ignored: new Set() },
            savedMetadata: { farm },
            quests: [],
            musicTracks: [],
            achievements: [],
        } as unknown as Player;
        expect(savePlayerData(player)).toBe(true);
        return loadPlayerSave('farmer')!.savedMetadata.farm;
    };

    it('is in the save to the last thing', () => {
        const farm = everything(SUMMER);
        expect(savedAndLoaded(farm)).toEqual(farm);
    });

    it('fares as if it had never been stopped, however often', () => {
        const until = SUMMER + 2 * DAY;
        const undisturbed = goesBy(everything(SUMMER), SUMMER, until, 25 * MINUTE, 7);
        expect(goesBy(everything(SUMMER), SUMMER, until, 25 * MINUTE, 7, savedAndLoaded)).toEqual(undisturbed);
    });

    it('catches up with what it missed when the server was away for an hour', () => {
        const farm = everything(SUMMER);
        const herb = [...places.values()].find(({ kind }) => kind === 'herb')!.object;
        passTime(farm, SUMMER + MINUTE, NEVER_ILL);
        const back = savedAndLoaded(farm);
        passTime(back, SUMMER + HOUR + MINUTE, NEVER_ILL);
        expect(patchOf(back, herb).stage).toBe(3);
    });
});

describe('a farm whose player is away', () => {
    it.each([1, 2, 3, 4, 5])('fares in a day as it does under their eyes (%i)', seed => {
        const until = SUMMER + DAY;
        const watched = goesBy(everything(SUMMER), SUMMER, until, LOOKED_OVER, seed);
        const away = goesBy(everything(SUMMER), SUMMER, until, DAY, seed);
        expect(away).toEqual(watched);
        // And they do fall ill, or it would say little
        expect(Object.values(away.patches).some(({ health }) => health)).toBe(true);
    });

    it('is there after a year, grown or dead, and waits for nothing more', () => {
        const farm = goesBy(everything(SUMMER), SUMMER, SUMMER + 365 * DAY, 365 * DAY, 1);
        for (const patch of Object.values(farm.patches)) {
            expect(patch.due).toBeUndefined();
            expect(patch.crop === undefined || patch.health === 'dead' || isGrown(patch)).toBe(true);
        }
        expect(hasRotted(binOf(farm, BIN)!, SUMMER + 365 * DAY)).toBe(true);
    });
});

describe('a farm at the turn of the year', () => {
    it.each([...new Set(Object.values(kinds).map(({ minutes }) => minutes))])(
        'has stages of %i minutes before midnight and after',
        minutes => {
            const farm: Farm = { early: 29, patches: {} };
            let ends = stageEnds(farm, NEW_YEARS_EVE - DAY, minutes);
            while (ends < NEW_YEARS_EVE + DAY) {
                const next = stageEnds(farm, ends, minutes);
                expect(next - ends).toBe(minutes * MINUTE);
                ends = next;
            }
        },
    );

    it('fares over it as on any other day', () => {
        // A multiple of four days, into which every length of a stage goes: 640 minutes nine times
        const summer = NEW_YEARS_EVE - 172 * DAY;
        const later = (farm: Farm, by: number): Farm =>
            JSON.parse(JSON.stringify(farm), (key, value) => (key === 'due' || key === 'rotsUntil' ? value + by : value));
        const thenAndThere = goesBy(everything(summer), summer, summer + 2 * DAY, 10 * MINUTE, 3);
        const overNewYear = goesBy(everything(NEW_YEARS_EVE), NEW_YEARS_EVE, NEW_YEARS_EVE + 2 * DAY, 10 * MINUTE, 3);
        expect(overNewYear).toEqual(later(thenAndThere, 172 * DAY));
    });
});
