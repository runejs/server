import {
    CANOE_STATIONS,
    CANOE_TYPES,
    WILDERNESS_INDEX,
    canReach,
    canoeTypeForShapeButton,
    canoeTypeForStage,
    destinationForTravelButton,
    stationFor,
} from './canoes.constants';

describe('canoes', () => {
    const type = (name: string) => CANOE_TYPES.find(candidate => candidate.name === name)!;

    it('has the four stations of March 2006 in river order, south to north', () => {
        expect(CANOE_STATIONS.map(station => station.name)).toEqual([
            'Lumbridge',
            "the Champions' Guild",
            'Barbarian Village',
            'Edgeville',
        ]);
        expect(CANOE_STATIONS.map(station => station.at.y)).toEqual([...CANOE_STATIONS.map(station => station.at.y)].sort((a, b) => a - b));
    });

    it('has the four canoes at their levels and experience', () => {
        expect(CANOE_TYPES.map(canoe => [canoe.name, canoe.level, canoe.experience])).toEqual([
            ['log', 12, 30],
            ['dugout', 27, 60],
            ['stable dugout', 42, 90],
            ['waka', 57, 150],
        ]);
    });

    it('draws each canoe on the station with its own stages', () => {
        const stages = CANOE_TYPES.flatMap(canoe => [canoe.floatStage, canoe.rollStage, canoe.paddleStage]);
        expect(new Set(stages).size).toBe(stages.length);
        for (const canoe of CANOE_TYPES) {
            expect(canoeTypeForStage(canoe.floatStage)).toBe(canoe);
            expect(canoeTypeForStage(canoe.rollStage)).toBe(canoe);
            expect(canoeTypeForStage(canoe.paddleStage)).toBe(canoe);
        }
    });

    it('finds a station by its map object and a canoe by its button', () => {
        expect(stationFor(12163)?.name).toBe('Lumbridge');
        expect(stationFor(12144)).toBeUndefined();
        // The buttons on the lit pictures of interface 52: "Make dugout canoe" and the others'
        expect([24, 25, 26, 27].map(button => canoeTypeForShapeButton(button)?.name)).toEqual(['log', 'dugout', 'stable dugout', 'waka']);
        expect(canoeTypeForShapeButton(1)).toBeUndefined();
    });

    it('reads a destination from the travel buttons, the Wilderness last', () => {
        expect(destinationForTravelButton(32)).toBe(0);
        expect(destinationForTravelButton(39)).toBe(3);
        expect(destinationForTravelButton(35)).toBe(WILDERNESS_INDEX);
        expect(destinationForTravelButton(2)).toBeUndefined();
    });

    describe('reach', () => {
        it('lets a log go one station either way', () => {
            expect(canReach(type('log'), 1, 0)).toBe(true);
            expect(canReach(type('log'), 1, 2)).toBe(true);
            expect(canReach(type('log'), 1, 3)).toBe(false);
        });

        it('lets a dugout go two and a stable dugout three', () => {
            expect(canReach(type('dugout'), 0, 2)).toBe(true);
            expect(canReach(type('dugout'), 0, 3)).toBe(false);
            expect(canReach(type('stable dugout'), 0, 3)).toBe(true);
        });

        it('keeps everything but a waka out of the Wilderness', () => {
            expect(canReach(type('stable dugout'), 3, WILDERNESS_INDEX)).toBe(false);
            expect(canReach(type('waka'), 0, WILDERNESS_INDEX)).toBe(true);
        });

        it('is no journey to where you already are', () => {
            expect(canReach(type('waka'), 2, 2)).toBe(false);
        });
    });
});
