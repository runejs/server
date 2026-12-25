import * as bones from '../../../data/config/items/bones.json';
import * as moreBones from '../../../data/config/items/imported/3000-3499.json';
import * as thieving from '../../../data/config/thieving.json';

/**
 * XP that later changed in OSRS, or that the review once had wrong, held to the guides of late 2006 (rune-js-research's
 * TIPIT-2006.md): a figure from today's wiki may be a later raise.
 */
describe('XP as it was in late 2006', () => {
    it.each([
        ['rs:object/2561', "baker's stall", 16],
        ['rs:object/635', 'tea stall', 16],
        ['rs:object/2560', 'silk stall', 24],
        ['rs:object/2563', 'fur stall', 36],
        ['rs:object/2565', 'silver stall', 54],
        ['rs:object/2564', 'spice stall', 81.3],
        ['rs:object/2562', 'gem stall', 16],
    ])('%s, the %s, gives %d', (object, name, xp) => {
        expect(thieving.stalls.find(stall => stall.object === object)).toMatchObject({ stall: name, xp });
    });

    it.each([
        ['rs:bones', 4.5],
        ['rs:bones_burnt', 4.5],
        ['rs:bones_wolf', 4.5],
        ['rs:bones_bat', 5.3],
        ['rs:bones_big', 15],
        ['rs:bones_jogre', 15],
        ['rs:bones_monkey_normal', 5],
        ['rs:bones_monkey_small_zombie', 5],
        ['rs:bones_monkey_large_zombie', 5],
        ['rs:bones_monkey_small_ninja', 16],
        ['rs:bones_monkey_medium_ninja', 18],
        ['rs:bones_monkey_gorilla', 18],
        ['rs:bones_monkey_bearded_gorilla', 20],
        ['rs:bones_monkey_skeleton_gorilla', 3],
        ['rs:burnt_jogre_bones', 16],
        ['rs:marinated_j_bones', 18],
        ['rs:marinated_j_bones:3133', 17],
        ['rs:bones_zogre', 22.5],
        ['rs:shaikahan_bones', 25],
        ['rs:bones_babydragon', 30],
        ['rs:bones_wyvern', 50],
        ['rs:bones_dragon', 72],
        ['rs:bones_fayrg', 84],
        ['rs:bones_raurg', 96],
        ['rs:bones_dagannoth', 125],
        ['rs:bones_ourg', 140],
    ])('burying %s gives %d', (key, xp) => {
        const items = { ...moreBones, ...bones } as unknown as Record<string, { metadata?: { prayerBuryXp?: number } }>;
        expect(items[key].metadata?.prayerBuryXp).toBe(xp);
    });
});
