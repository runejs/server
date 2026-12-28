import * as thieving from '../../../../data/config/thieving.json';

describe('a stall a quest keeps people from', () => {
    const kept = thieving.stalls.filter(stall => 'quest' in stall);

    it('is one of the two in Rellekka', () => {
        expect(kept.map(({ object }) => object)).toEqual(['rs:object/4277', 'rs:object/4278']);
    });

    it.each(kept.map(stall => [stall.object, stall]))('says why, %s', (_, stall) => {
        expect(stall).toHaveProperty('refusal', expect.stringMatching(/^The .+ is staring at you suspiciously\./));
    });
});
