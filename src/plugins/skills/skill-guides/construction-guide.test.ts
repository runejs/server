import * as guide from './construction.json';

/**
 * The Construction skill guide holds nothing from after October 2006 (review construction CN-35, C11): no later
 * rooms, furniture or features, and no room limit above 20. The thrones are in tip.it's Construction calculator of then.
 */
describe('the Construction skill guide', () => {
    const lines = guide.sub_guides.flatMap(sub => sub.lines.map(line => line.text));
    const later = [
        /lea.*gue/i,
        /menagerie/i,
        /superior garden/i,
        /achievement/i,
        /(ancient|lunar|dark) altar/i,
        /mythical/i,
        /outfit stand/i,
        /trophy (case|pedestal)/i,
        /banner stand/i,
        /mounted (emblem|coins|digsite)/i,
        /cape hanger/i,
        /quest list/i,
        /combat dummy/i,
        /topiary bush|zen theme|otherworldly/i,
        /(teak|gnome|marble) (garden )?bench$/i,
        /obelisk/i,
        /moneybag/i,
        /spice rack/i,
        /jewellery box/i,
        /trailblazer/i,
        /pet arena|habitat/i,
        /tip jar/i,
        /spirit tree/i,
        /fairy ring/i,
        /mahogany homes/i,
        /stash/i,
        /hallowed/i,
        /maximum rooms/i,
    ];

    it.each(later)('has nothing matching %s', pattern => {
        expect(lines.filter(line => pattern.test(line))).toEqual([]);
    });

    it('has the two last thrones, and nothing twice in a tab', () => {
        expect(lines).toEqual(expect.arrayContaining(['Crystal throne', 'Demonic throne']));
        for (const { name, lines } of guide.sub_guides) {
            const rows = lines.map(({ level, text }) => `${name}: ${level} ${text}`);
            expect(rows).toEqual([...new Set(rows)]);
        }
    });
});
