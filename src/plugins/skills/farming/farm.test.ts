import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import { gardeners } from '../../../../data/config/farming.json';
import {
    type Farm,
    charges,
    clear,
    crops,
    fell,
    growsAgain,
    hasten,
    illnessOf,
    isGrown,
    kinds,
    looksOf,
    passTime,
    patchOf,
    places,
    plant,
    stageEnds,
} from './farm';

const MINUTE = 60_000;
const NOON = Date.UTC(2026, 11, 25, 12);
const NEVER_ILL = () => 0.999;
const ALWAYS_ILL = () => 0;

const FALADOR = { allotment: 'rs:object/8550', flower: 'rs:object/7847', herb: 'rs:object/8150' };
const farm = (): Farm => ({ early: 0, patches: {} });
/** A cleared patch with something just planted on it. */
const planted = (on: Farm, object: string, crop: string, at = NOON): void => {
    Object.assign(patchOf(on, object), { weeds: 0 });
    plant(on, object, crop, at);
};

describe('the farming data', () => {
    const { objectStore, varbitStore } = new Filestore('cache', { xteas: {} }).configStore;
    /** What a patch looks like at a value of its varbit. */
    const looks = (object: string, value: number) => {
        const patch = objectStore.getObject(Number(object.split('/')[1]))!;
        return objectStore.getObject(patch.configChangeDest![value]);
    };
    const patchFor = (kind: string): string => [...places.values()].find(place => place.kind === kind)!.object;
    /** How the cache calls the crops of a kind, where it does not call them by their own names. */
    // Herbs look alike until they are picked, but for goutweed
    const NAMES: Record<string, RegExp> = { herb: /herbs/i, goutweed: /goutweed/i };

    it('has the varbit each patch hangs on, and no two on one', () => {
        for (const { object, varbit } of places.values()) {
            expect([object, objectStore.getObject(Number(object.split('/')[1]))!.varbitId]).toEqual([object, varbit]);
            expect(varbitStore.getVarbit(varbit)).toBeDefined();
        }
        expect(new Set([...places.values()].map(({ varbit }) => varbit)).size).toBe(places.size);
    });

    it('has seeds and produce that are items', () => {
        const keys = [...crops.values()].flatMap(({ seed, produce, roots, cuts, pot }) => [
            seed,
            ...[produce, roots, cuts?.item, pot?.sown, pot?.watered, pot?.sapling].filter(key => key !== undefined),
        ]);
        expect(keys.filter(key => !(gameId(key) > 0))).toEqual([]);
        // Every seed and sapling is planted for one crop
        expect(new Set([...crops.values()].map(({ seed }) => seed)).size).toBe(crops.size);
    });

    it('has one gardener to each patch that is looked after, and a charge of real things for all that grows there', () => {
        const LOOKED_AFTER = ['allotment', 'hops', 'tree', 'fruit tree', 'bush', 'spirit tree'];
        const patches = [...places.values()].filter(({ kind }) => LOOKED_AFTER.includes(kind)).map(({ object }) => object);
        expect(Object.values(gardeners).flat().sort()).toEqual(patches.sort());
        expect([...charges.keys()].sort()).toEqual(
            [...crops]
                .filter(([, { kind }]) => LOOKED_AFTER.includes(kind))
                .map(([name]) => name)
                .sort(),
        );
        const things = [...charges.values()].flatMap(({ items }) => Object.keys(items));
        expect(things.filter(key => !(gameId(key) > 0))).toEqual([]);
    });

    it.each([...crops])('has every look of %s right', (name, crop) => {
        const object = patchFor(crop.kind);
        const wanted = NAMES[name] ?? NAMES[crop.kind] ?? new RegExp(name.slice(0, 5), 'i');
        const shown = (patch: object) => looks(object, looksOf({ weeds: 0, stage: 0, crop: name, ...patch }))!;
        for (let stage = 0; stage <= crop.stages; stage++) {
            const { name: called, options } = shown({ stage });
            expect([name, stage, called]).toEqual([name, stage, expect.stringMatching(wanted)]);
            const offered = options?.find(option => /^(harvest|pick|check)/i.test(option ?? ''));
            const wantedOption = stage < crop.stages ? undefined : crop.check === undefined ? expect.anything() : 'Check-health';
            // What has been checked can only be talked to, felled or picked
            expect([name, stage, offered]).toEqual([name, stage, wantedOption]);
        }
        for (let stage = 1; stage < crop.stages; stage++) {
            expect(shown({ stage, health: 'ill' }).name).toMatch(/diseased/i);
            expect(shown({ stage, health: 'dead' }).name).toMatch(/dead/i);
        }
        if (kinds[crop.kind].watered) {
            for (let stage = 0; stage < crop.stages; stage++) {
                const dry = looksOf({ weeds: 0, stage, crop: name });
                const wet = looksOf({ weeds: 0, stage, crop: name, watered: true });
                expect(wet).not.toBe(dry);
                expect(looks(object, wet)!.name).toMatch(wanted);
            }
        }
    });

    const perennials = [...crops].filter(([, { check }]) => check !== undefined);
    it.each(perennials)('has every look of %s right once it has been checked', (name, crop) => {
        const object = patchFor(crop.kind);
        const optionsOf = (patch: object): string =>
            looks(object, looksOf({ weeds: 0, stage: crop.stages, crop: name, checked: true, ...patch }))!
                .options!.filter(Boolean)
                .join(', ');
        for (let fruit = 0; crop.bears && fruit <= crop.bears.holds; fruit++) {
            expect([name, fruit, /^Pick/.test(optionsOf({ fruit }))]).toEqual([name, fruit, fruit > 0]);
        }
        if (crop.kind === 'tree' || crop.kind === 'fruit tree') {
            expect(optionsOf({ fruit: crop.bears ? 0 : undefined })).toMatch(/^Chop[ -]down/);
            expect(looks(object, looksOf({ weeds: 0, stage: crop.stages, crop: name, checked: true, stump: true }))!.name).toMatch(
                /stump/i,
            );
        }
    });

    it('shows a mushroom patch with fewer and fewer', () => {
        const values = [6, 5, 4, 3, 2, 1].map(lives => looksOf({ weeds: 0, stage: 6, crop: 'bittercap mushroom', lives }));
        expect(values).toEqual([10, 11, 12, 13, 14, 15]);
    });

    it('shows a patch with its weeds, and a scarecrow', () => {
        const values = [3, 2, 1, 0].map(weeds => looksOf({ weeds, stage: 0 }));
        expect(values).toEqual([0, 1, 2, 3]);
        expect(looks(patchFor('flower'), looksOf({ weeds: 0, stage: 0, scarecrow: true }))!.name).toBe('Scarecrow');
    });
});

describe('a farm', () => {
    it('grows a crop to the end in as many stages as it has, whoever is there', () => {
        const mine = farm();
        planted(mine, FALADOR.allotment, 'potato');
        passTime(mine, NOON + 39 * MINUTE, NEVER_ILL);
        expect(patchOf(mine, FALADOR.allotment)).toMatchObject({ stage: 3 });
        expect(passTime(mine, NOON + 40 * MINUTE, NEVER_ILL)).toEqual(new Set([FALADOR.allotment]));
        expect(patchOf(mine, FALADOR.allotment)).toEqual({ weeds: 0, crop: 'potato', stage: 4, lives: 3 });
        // Nothing comes of it any more
        expect(passTime(mine, NOON + 10_000 * MINUTE, ALWAYS_ILL).size).toBe(0);
    });

    it('ends its stages by the clock, moved by its own minutes', () => {
        expect(stageEnds({ early: 0, patches: {} }, NOON + MINUTE, 20)).toBe(NOON + 20 * MINUTE);
        expect(stageEnds({ early: 7, patches: {} }, NOON + MINUTE, 20)).toBe(NOON + 13 * MINUTE);
        expect(stageEnds({ early: 7, patches: {} }, NOON + 13 * MINUTE, 20)).toBe(NOON + 33 * MINUTE);
    });

    it('loses what is ill and not cured, but nothing in its first stage nor grown', () => {
        const mine = farm();
        planted(mine, FALADOR.herb, 'guam');
        passTime(mine, NOON + 20 * MINUTE, ALWAYS_ILL);
        expect(patchOf(mine, FALADOR.herb)).toMatchObject({ stage: 1, health: 'ill', due: NOON + 40 * MINUTE });
        passTime(mine, NOON + 40 * MINUTE, NEVER_ILL);
        expect(patchOf(mine, FALADOR.herb)).toMatchObject({ stage: 1, health: 'dead' });
        expect(patchOf(mine, FALADOR.herb).due).toBeUndefined();
    });

    it('falls ill as often as the OSRS wiki says, and less with compost and with water', () => {
        const guam = crops.get('guam')!;
        expect([{}, { compost: 'compost' as const }, { compost: 'supercompost' as const }].map(patch => illnessOf(guam, patch))).toEqual([
            27, 14, 6,
        ]);
        const potato = crops.get('potato')!;
        expect(illnessOf(potato, { watered: true })).toBeLessThan(illnessOf(potato, {}));
    });

    it('has more of a patch that was treated', () => {
        const lives = (['compost', 'supercompost'] as const).map(compost => {
            const mine = farm();
            planted(mine, FALADOR.allotment, 'potato');
            patchOf(mine, FALADOR.allotment).compost = compost;
            passTime(mine, NOON + 60 * MINUTE, NEVER_ILL);
            return patchOf(mine, FALADOR.allotment).lives;
        });
        expect(lives).toEqual([4, 5]);
    });

    it('keeps onions well beside grown marigolds, from when they have grown', () => {
        const beside = (flowersAt: number): string | undefined => {
            const mine = farm();
            planted(mine, FALADOR.flower, 'marigold', flowersAt);
            planted(mine, FALADOR.allotment, 'onion');
            // The marigolds themselves are lucky
            passTime(mine, flowersAt + 20 * MINUTE, NEVER_ILL);
            passTime(mine, NOON + 20 * MINUTE, ALWAYS_ILL);
            return patchOf(mine, FALADOR.allotment).health;
        };
        expect(beside(NOON - 40 * MINUTE)).toBeUndefined();
        const other = farm();
        planted(other, FALADOR.allotment, 'cabbage');
        Object.assign(patchOf(other, FALADOR.flower), { weeds: 0, crop: 'marigold', stage: 4 });
        passTime(other, NOON + 10 * MINUTE, ALWAYS_ILL);
        expect(patchOf(other, FALADOR.allotment).health).toBe('ill');
        Object.assign(patchOf(other, 'rs:object/7848'), { weeds: 0, scarecrow: true });
        planted(other, 'rs:object/8552', 'sweetcorn');
        passTime(other, NOON + 10 * MINUTE, ALWAYS_ILL);
        expect(patchOf(other, 'rs:object/8552').health).toBeUndefined();
    });

    it('never falls ill while a gardener is paid, and pays again for what is planted next', () => {
        const mine = farm();
        planted(mine, FALADOR.allotment, 'potato');
        patchOf(mine, FALADOR.allotment).paid = true;
        passTime(mine, NOON + 40 * MINUTE, ALWAYS_ILL);
        expect(patchOf(mine, FALADOR.allotment)).toMatchObject({ stage: 4 });
        expect(patchOf(mine, FALADOR.allotment).health).toBeUndefined();
        clear(mine, FALADOR.allotment, NOON);
        expect(patchOf(mine, FALADOR.allotment).paid).toBeUndefined();
    });

    it('is overgrown again when it is left alone, and never more than that', () => {
        const mine = farm();
        mine.patches[FALADOR.herb] = { weeds: 0, stage: 0, due: NOON + 5 * MINUTE };
        passTime(mine, NOON + 10 * MINUTE, NEVER_ILL);
        expect(patchOf(mine, FALADOR.herb).weeds).toBe(2);
        passTime(mine, NOON + 1000 * MINUTE, NEVER_ILL);
        expect(patchOf(mine, FALADOR.herb)).toEqual({ weeds: 3, stage: 0 });
    });

    it('has berries and fruit grow again, and a felled tree stand again', () => {
        const mine = farm();
        const BUSH = 'rs:object/7577';
        planted(mine, BUSH, 'redberry');
        passTime(mine, NOON + 100 * MINUTE, NEVER_ILL);
        const bush = patchOf(mine, BUSH);
        expect(bush).toMatchObject({ stage: 5, fruit: 4 });
        Object.assign(bush, { checked: true, fruit: 0 });
        growsAgain(mine, BUSH, NOON + 100 * MINUTE);
        passTime(mine, NOON + 140 * MINUTE, NEVER_ILL);
        expect(bush.fruit).toBe(2);
        passTime(mine, NOON + 1000 * MINUTE, NEVER_ILL);
        expect([bush.fruit, bush.due]).toEqual([4, undefined]);

        const TREE = 'rs:object/8388';
        planted(mine, TREE, 'oak');
        passTime(mine, NOON + 160 * MINUTE, NEVER_ILL);
        const tree = patchOf(mine, TREE);
        tree.checked = true;
        fell(mine, TREE, NOON + 161 * MINUTE);
        expect(looksOf(tree)).toBe(14);
        passTime(mine, NOON + 161 * MINUTE, NEVER_ILL);
        expect(looksOf(tree)).toBe(13);
    });

    it('can be hastened', () => {
        const mine = farm();
        planted(mine, FALADOR.flower, 'limpwurt');
        hasten(mine, 20);
        passTime(mine, NOON, NEVER_ILL);
        expect(isGrown(patchOf(mine, FALADOR.flower))).toBe(true);
    });

    it('gives a save nothing it cannot keep', () => {
        const mine = farm();
        planted(mine, FALADOR.allotment, 'watermelon');
        passTime(mine, NOON + 25 * MINUTE, ALWAYS_ILL);
        expect(JSON.parse(JSON.stringify(mine))).toEqual(mine);
    });
});
