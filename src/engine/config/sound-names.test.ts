import { CACHE_KINDS, KindRegistry } from '@engine/config/kind-registries';
import { kindRefResolver } from './cache-refs';
import { SoundNames, buildSoundNames } from './sound-names';

describe("Jagex's names for the 435's sounds", () => {
    const bytes = (...values: number[]) => Uint8Array.from(values);

    describe('built from two sources compared by bytes', () => {
        const ours = new Map([
            [0, bytes(1)],
            [1, bytes(2)],
            [2, bytes(3)],
            [3, bytes(4)],
            [4, bytes(1)],
            [5, bytes(5)],
        ]);
        const gamevals = new Map([
            [0, 'Bat_Death'],
            [1, 'eyeglo_coin'],
            [2, 'blade4'],
            [3, 'charmflute_a#'],
            [4, 'bat_death_1'],
            [5, 'sourhog_hit'],
        ]);
        // Lost City's names, matched by bytes, never by its own numbers
        const lostCity = [
            { name: 'bat_death', bytes: bytes(1) },
            { name: 'sound_316', bytes: bytes(2) },
            { name: 'brassclash2', bytes: bytes(3) },
            { name: 'charmflute_a#', bytes: bytes(4) },
        ];
        const built = buildSoundNames(ours, gamevals, lostCity);

        it('names an id both agree on, in lower case', () => expect(built.names.bat_death).toBe(0));

        it("names an id Lost City names nothing real by gamevals' name alone, and marks it", () => {
            expect(built.names.eyeglo_coin).toBe(1);
            expect(built.names.sourhog_hit).toBe(5);
            expect(built.gamevals_only).toEqual(expect.arrayContaining([1, 5]));
        });

        it("takes gamevals' name for a copy of bytes Lost City names at another of our ids", () => expect(built.names.bat_death_1).toBe(4));

        it('leaves an id the two name differently unnamed, on the review list', () => {
            expect(built.names.blade4).toBeUndefined();
            expect(built.review).toEqual([{ id: 2, gamevals: 'blade4', lost_city: ['brassclash2'] }]);
        });

        it('lists a name no key can spell instead of rewriting it', () => {
            expect(Object.values(built.names)).not.toContain(3);
            expect(built.unkeyable).toEqual([{ id: 3, name: 'charmflute_a#' }]);
        });
    });

    describe('the shipped table', () => {
        const names = SoundNames.load('data/config/registry/sound-names.json');

        it('names the sounds content plays by number as captures and research show them', () => {
            expect(names.nameOf(71)).toBe('iron_door_open');
            expect(names.idOf('spellfail')).toBe(227);
            expect(names.idOf('goblin_attack')).toBe(469);
            expect(names.idOf('goblin_death')).toBe(471);
        });

        it("names only the 435's own, and leaves the two on review unnamed", () => {
            expect([...names.names.values()].every(id => id < CACHE_KINDS.sounds.native)).toBe(true);
            expect(names.nameOf(1979)).toBeUndefined();
            expect(names.nameOf(2751)).toBeUndefined();
        });
    });

    describe('in a config or a hook', () => {
        const registries = Object.fromEntries(
            (['models', 'sequences', 'varbits', 'varps', 'spotanims', 'sounds'] as const).map(kind => [kind, new KindRegistry(kind)]),
        ) as Parameters<typeof kindRefResolver>[0];
        registries.sounds.seed('gwd:godwars_axe_throw', 3242);
        const ref = kindRefResolver(registries, { sounds: new SoundNames(new Map([['goblin_attack', 469]])) });

        it("resolves rs:sound/<name> to the 435's id, beside rs:sound/<number>, a number and a mod's key", () => {
            expect(ref('sounds', 'rs:sound/goblin_attack', 'A test')).toBe(469);
            expect(ref('sounds', 'rs:sound/469', 'A test')).toBe(469);
            expect(ref('sounds', 469, 'A test')).toBe(469);
            expect(ref('sounds', 'gwd:godwars_axe_throw', 'A test')).toBe(3242);
        });

        it('refuses a name no sound has, and a name for a kind without names', () => {
            expect(() => ref('sounds', 'rs:sound/gong', 'A test')).toThrow('A test names rs:sound/gong, but no 435 sound is called gong.');
            expect(() => ref('models', 'rs:model/general_graardor', 'A test')).toThrow('(that kind has no names)');
        });
    });
});
