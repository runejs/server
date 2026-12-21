import * as guide from './construction.json';

/**
 * The Construction skill guide holds nothing from after October 2006 (review construction CN-35, C11): no later
 * rooms, furniture or features, and no room limit above 20.
 */
describe('the Construction skill guide', () => {
    const lines = guide.sub_guides.flatMap(sub => sub.lines.map(line => line.text));
    const later = [
        /league/i,
        /leauge/i,
        /menagerie/i,
        /superior garden/i,
        /achievement/i,
        /crystal throne/i,
        /demonic throne/i,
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
});
