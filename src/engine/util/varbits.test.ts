import { setVarbit } from './varbits';

jest.mock('@server/game/game-server', () => ({
    filestore: {
        configStore: {
            varbitStore: {
                getVarbit: (id: number) => {
                    // Four 8-bit lanes in one config, as the canoe stations use (1839-1842 in config 674).
                    const lane = id - 1839;
                    return lane >= 0 && lane < 4
                        ? { gameId: id, index: 674, leastSignificantBit: lane * 8, mostSignificantBit: lane * 8 + 7 }
                        : null;
                },
            },
        },
    },
}));

describe('setting a varbit', () => {
    const player = () => {
        const sent: Array<[number, number]> = [];
        return {
            metadata: { configs: [] as number[] },
            outgoingPackets: {
                updateClientConfig(configId: number, value: number) {
                    sent.push([configId, value]);
                    this.player.metadata.configs[configId] = value;
                },
                player: undefined as unknown as { metadata: { configs: number[] } },
            },
            sent,
        };
    };

    const make = () => {
        const p = player();
        p.outgoingPackets.player = p;
        return p;
    };

    it('writes only its own lane and sends the whole config', () => {
        const p = make();
        setVarbit(p, 1839, 10);
        expect(p.sent).toEqual([[674, 10]]);
        setVarbit(p, 1840, 3);
        expect(p.sent[1]).toEqual([674, 10 | (3 << 8)]);
    });

    it('clears a lane back to zero without touching the others', () => {
        const p = make();
        setVarbit(p, 1839, 10);
        setVarbit(p, 1840, 5);
        setVarbit(p, 1839, 0);
        expect(p.metadata.configs[674]).toBe(5 << 8);
    });

    it('packs the top lane at the top of the word', () => {
        const p = make();
        setVarbit(p, 1842, 9);
        expect(p.metadata.configs[674]).toBe(9 << 24);
    });

    it('goes negative once the top lane uses its high bit, which the packet must carry in full', () => {
        const p = make();
        setVarbit(p, 1842, 200);
        expect(p.metadata.configs[674]).toBeLessThan(0);
        expect((p.metadata.configs[674] >>> 24) & 0xff).toBe(200);
    });

    it('refuses a varbit the cache does not have', () => {
        expect(() => setVarbit(make(), 1, 1)).toThrow('Could not find varbit definition for id 1');
    });
});
