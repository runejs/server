import { cameraBlocks, convertBlock, renderSkeleton } from './convert';

const SCRIPT = `[opnpc1,somebody]
~chatnpc("<p,neutral>Hello.");

[label,show_the_gate]
// numbers from a capture
p_teleport(0_40_49_47_16);
cam_moveto(0_40_49_45_24, 270, 0, 100);
cam_lookat(0_40_49_43_17, 200, 2, 10);
p_delay(1);
if (%some_varp = 1) {
    cam_shake(4, 0, 30, 2);
}
~forcemove(movecoord(coord, -2, 0, 0));
~chatplayer("<p,shock>What|was that?");
def_coord $spot = 0_40_49_39_23;
cam_lookat($spot, 100, 0, 100);
cam_moveto(movecoord(loc_coord, 1, 0, 0), 300, 4, 2);
cam_reset;

[label,elsewhere]
mes("Nothing here.");
`;

describe('the camera bridge', () => {
    it('finds the blocks that move the camera', () => {
        expect(cameraBlocks(SCRIPT)).toEqual(['label,show_the_gate']);
    });

    it("lays a block out in ticks: waits, the player's forced walk and chat all take their time", () => {
        const conversion = convertBlock(SCRIPT, 'show_the_gate')!;
        const timed = conversion.entries.filter(entry => entry.kind !== 'comment').map(entry => [entry.at, entry.kind]);
        expect(timed).toEqual([
            [0, 'player'],
            [0, 'camera'],
            [0, 'camera'],
            // p_delay(1) holds two ticks
            [2, 'camera'],
            // the walk of two tiles takes two ticks, then the chat waits for its click
            [2, 'player'],
            [4, 'dialogue'],
            [5, 'camera'],
            [5, 'camera'],
        ]);
        expect(conversion.length).toBe(6);
    });

    it("keeps RuneScript's numbers, works out the coordinates it can, and says which it cannot", () => {
        const conversion = convertBlock(SCRIPT, 'show_the_gate')!;
        const camera = conversion.entries.filter(entry => entry.kind === 'camera').map(entry => (entry as { code: string }).code);
        expect(camera).toEqual([
            "camMoveTo(0, '0_40_49_45_24', 270, 0, 100)",
            "camLookAt(0, '0_40_49_43_17', 200, 2, 10)",
            'camShake(2, 4, 0, 30, 2)',
            "camLookAt(5, '0_40_49_39_23', 100, 0, 100)",
            'camReset(5)',
        ]);
        expect(conversion.unresolved).toEqual(['cam_moveto(movecoord(loc_coord, 1, 0, 0), 300, 4, 2);']);
        const withTheLoc = convertBlock(SCRIPT, 'show_the_gate', { loc: { x: 2600, y: 3150, level: 0 } })!;
        expect(withTheLoc.unresolved).toEqual([]);
    });

    it("writes the chat without its chathead mood, and the script's comments where they were", () => {
        const skeleton = renderSkeleton(convertBlock(SCRIPT, 'show_the_gate')!, ['From a test']);
        expect(skeleton).toContain("{ at: 4, dialogue: [{ who: 'player', text: 'What was that?' }] }");
        expect(skeleton).toContain('// 0: script: numbers from a capture');
        expect(skeleton).toContain('// 2: if (%some_varp = 1) {');
        expect(skeleton.startsWith('// From a test')).toBe(true);
    });
});
