import * as data from '../../../../data/config/firemaking.json';

/** A booth of each bank the 435 map has beyond Lost City's zones: no fire is lit beside it. */
describe('the banks no fire is lit in', () => {
    it.each([
        ['Lumbridge Castle', 3208, 3221, 2],
        ['Canifis', 3513, 3480, 0],
        ['Port Phasmatys', 3688, 3465, 0],
        ['Nardah', 3426, 2891, 0],
        ["Mos Le'Harmless", 3681, 2982, 0],
        ['Keldagrim', 2836, 10206, 0],
        ["the Void Knights' outpost", 2666, 2652, 0],
        ['Lunar Isle', 2098, 3920, 0],
        ['2131,4906', 2131, 4907, 0],
        ['Varrock west', 3186, 3440, 0],
    ])('%s', (_, x, y, level) => {
        const zone = data.bankZones.find(
            ({ from, to }) => x >= from[0] && x <= to[0] && y >= from[1] && y <= to[1] && level >= from[2] && level <= to[2],
        );
        expect(zone).toBeDefined();
    });
});
