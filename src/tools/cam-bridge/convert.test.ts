import { cameraBlocks, convertAll, convertBlock, renderSkeleton } from './convert';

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

/** The entries that are steps, as [tick, kind]. */
const timed = (script: string, block: string, places = {}) =>
    convertBlock(script, block, places)!
        .entries.filter(entry => entry.kind !== 'comment')
        .map(entry => [entry.at, entry.kind]);

const codes = (script: string, block: string, places = {}) =>
    convertBlock(script, block, places)!
        .entries.filter(entry => 'code' in entry)
        .map(entry => (entry as { code: string }).code);

const comments = (script: string, block: string, places = {}) =>
    convertBlock(script, block, places)!
        .entries.filter(entry => entry.kind === 'comment')
        .map(entry => `${entry.at}: ${(entry as { text: string }).text}`);

describe('the camera bridge', () => {
    it('finds the blocks that move the camera', () => {
        expect(cameraBlocks(SCRIPT)).toEqual(['label,show_the_gate']);
    });

    it("lays a block out in ticks: waits and the player's forced walk take their time, a chat none", () => {
        expect(timed(SCRIPT, 'show_the_gate')).toEqual([
            [0, 'player'],
            [0, 'camera'],
            [0, 'camera'],
            // p_delay(1) holds two ticks
            [2, 'camera'],
            // the walk of two tiles takes two ticks; the chat waits for its click, and the script goes on on the
            // click's own tick (engine-377 ResumePauseButtonHandler.ts:7-12), so what follows plays on the same tick
            [2, 'player'],
            [4, 'dialogue'],
            [4, 'camera'],
            [4, 'camera'],
        ]);
        expect(convertBlock(SCRIPT, 'show_the_gate')!.length).toBe(5);
        expect(convertBlock(SCRIPT, 'show_the_gate')!.short).toBeNull();
    });

    it("keeps RuneScript's numbers, works out the coordinates it can, and says which it cannot", () => {
        const conversion = convertBlock(SCRIPT, 'show_the_gate')!;
        const camera = conversion.entries.filter(entry => entry.kind === 'camera').map(entry => (entry as { code: string }).code);
        expect(camera).toEqual([
            "camMoveTo(0, '0_40_49_45_24', 270, 0, 100)",
            "camLookAt(0, '0_40_49_43_17', 200, 2, 10)",
            'camShake(2, 4, 0, 30, 2)',
            "camLookAt(4, '0_40_49_39_23', 100, 0, 100)",
            'camReset(4)',
        ]);
        expect(conversion.unresolved).toEqual(['cam_moveto(movecoord(loc_coord, 1, 0, 0), 300, 4, 2);']);
        const withTheLoc = convertBlock(SCRIPT, 'show_the_gate', { loc: { x: 2600, y: 3150, level: 0 } })!;
        expect(withTheLoc.unresolved).toEqual([]);
    });

    it("writes the chat with its chathead mood as the emote, its | as a line break, and the script's comments where they were", () => {
        const skeleton = renderSkeleton(convertBlock(SCRIPT, 'show_the_gate')!, ['From a test']);
        expect(skeleton).toContain("{ at: 4, dialogue: [{ who: 'player', emote: 'SHOCKED', text: 'What\\nwas that?' }] }");
        expect(skeleton).toContain('// 0: script: numbers from a capture');
        expect(skeleton).toContain('// 2: if (%some_varp = 1) {');
        expect(skeleton.startsWith('// From a test')).toBe(true);
    });

    it("takes the mood by Lost City's mesanim names, and says when it knows none", () => {
        const script = `[label,moods]
~chatnpc("<p,quiz>Who goes there?");
~chatnpcnoturn("<p,goblinchat>Me!");
~chatnpc_specific("General Khazard", general_khazard, "<p,skull>Welcome.");
~chatplayer("<p,neutal>Hello.");
~mesbox("<p,happy>Some text.");
cam_reset;
`;
        const lines = convertBlock(script, 'moods')!.entries.filter(entry => entry.kind === 'dialogue');
        expect(lines).toEqual([
            { at: 0, kind: 'dialogue', who: 'npc', text: 'Who goes there?', emote: 'POMPOUS' },
            { at: 0, kind: 'dialogue', who: 'npc', text: 'Me!', emote: 'GOBLIN' },
            { at: 0, kind: 'dialogue', who: 'npc', text: 'Welcome.', emote: 'UNKOWN_CREATURE' },
            { at: 0, kind: 'dialogue', who: 'player', text: 'Hello.' },
            { at: 0, kind: 'dialogue', who: 'text', text: 'Some text.' },
        ]);
        expect(comments(script, 'moods')).toEqual(['0: <p,neutal> is no mesanim the bridge knows: the line plays the default face']);
    });

    it('starts a ported cutscene without a fade and leaves the player where the script put them', () => {
        const skeleton = renderSkeleton(convertBlock(SCRIPT, 'show_the_gate')!, []);
        expect(skeleton).toContain('fade: false,');
        expect(skeleton).toContain("end: 'stay',");
    });

    it('keeps a move behind an inline condition as a comment with its condition, and forgets where the player is', () => {
        // Lost City quest_zombiequeen.rs2 zq_showdown_nazastarool
        const script = `[label,showdown]
cam_shake(0, 10, 0, 0);
if(coordx(coord) = 2893) p_teleport(movecoord(coord, -1, 0, 0));
else if(coordz(coord) = 9488) p_teleport(movecoord(coord, 0, 0, -1));
else ~forcemove(movecoord(coord, 1, 0, 0));
cam_lookat(movecoord(coord, 0, 0, 3), 200, 0, 100);
if (%x = 1) {
    mes("A block if is laid out in order.");
}
`;
        const from = { player: { x: 2893, y: 9489, level: 0 } };
        expect(timed(script, 'showdown', from)).toEqual([[0, 'camera']]);
        const conversion = convertBlock(script, 'showdown', from)!;
        expect(conversion.unresolved).toEqual([
            'if(coordx(coord) = 2893) p_teleport(movecoord(coord, -1, 0, 0));',
            'else if(coordz(coord) = 9488) p_teleport(movecoord(coord, 0, 0, -1));',
            'else ~forcemove(movecoord(coord, 1, 0, 0));',
            'cam_lookat(movecoord(coord, 0, 0, 3), 200, 0, 100);',
        ]);
        expect(comments(script, 'showdown', from)[0]).toMatch(
            /^0: if\(coordx\(coord\) = 2893\) p_teleport\(movecoord\(coord, -1, 0, 0\)\); \(conditional: /,
        );
        // The forced walk behind `else` may or may not wait
        expect(conversion.short).toBe(0);
    });

    it('counts world_delay and npc_delay as n + 1, and lists the waits it cannot count', () => {
        const script = `[label,waits]
world_delay(3);
cam_reset;
npc_delay(1);
cam_reset;
p_delay($delay);
cam_reset;
p_arrivedelay;
def_int $choice = ~p_choice2("Yes", 1, "No", 2);
~objbox(bronze_sword, "A sword.", 250, 0, 0);
cam_reset;
delay(2);
cam_reset;
`;
        expect(timed(script, 'waits')).toEqual([
            [4, 'camera'],
            [6, 'camera'],
            [6, 'camera'],
            [6, 'camera'],
            // delay(n) is no RuneScript command (engine.rs2 has p_delay, npc_delay and world_delay): it waits nothing
            [6, 'camera'],
        ]);
        const conversion = convertBlock(script, 'waits')!;
        expect(conversion.unresolved).toEqual([
            'p_delay($delay);',
            'p_arrivedelay;',
            'def_int $choice = ~p_choice2("Yes", 1, "No", 2);',
            '~objbox(bronze_sword, "A sword.", 250, 0, 0);',
        ]);
        expect(conversion.short).toBe(6);
        const skeleton = renderSkeleton(conversion, []);
        expect(skeleton).toContain('// SHORT: from tick 6 on');
        expect(skeleton).toContain(
            '// 6: p_delay($delay); (p_delay by a value only the running game knows: a wait the bridge cannot count',
        );
    });

    it('walks the player through ~forcemove unclipped, and shows a p_teleport of 1-2 tiles on one floor as a step', () => {
        const script = `[label,moves]
~forcemove(movecoord(coord, -2, 0, 0));
p_teleport(movecoord(coord, 1, 0, 0));
p_teleport(movecoord(coord, 2, 0, 2));
p_teleport(movecoord(coord, 3, 0, 0));
p_teleport(movecoord(coord, 0, 1, 0));
~forcemove(coord);
cam_reset;
`;
        expect(codes(script, 'moves', { player: { x: 3200, y: 3200, level: 0 } })).toEqual([
            "{ at: 0, actor: 'player', walk: [{ x: 3198, y: 3200 }], ticks: 2, forced: true }",
            "{ at: 2, actor: 'player', walk: [{ x: 3199, y: 3200 }], ticks: 1, forced: true }",
            "{ at: 2, actor: 'player', run: [{ x: 3201, y: 3202 }], ticks: 1, forced: true }",
            "{ at: 2, actor: 'player', teleport: { x: 3204, y: 3202, level: 0 } }",
            // movecoord's level change is kept
            "{ at: 2, actor: 'player', teleport: { x: 3204, y: 3202, level: 1 } }",
            // a forcemove to where the player stands neither moves nor waits (agility.rs2:19-22)
            'camReset(2)',
        ]);
    });

    it('follows the player through p_telejump and p_exactmove, and loses them on p_walk', () => {
        const script = `[label,follow]
p_telejump(0_50_50_10_10);
p_exactmove(coord, movecoord(coord, 0, 0, -1), 30, 56, ^exact_north);
cam_moveto(movecoord(coord, 0, 0, 2), 300, 0, 100);
p_walk(0_50_50_20_20);
cam_lookat(coord, 300, 0, 100);
`;
        const conversion = convertBlock(script, 'follow', { player: { x: 1, y: 1, level: 0 } })!;
        expect(codes(script, 'follow', { player: { x: 1, y: 1, level: 0 } })).toEqual([
            "{ at: 0, actor: 'player', teleport: { x: 3210, y: 3210, level: 0 } }",
            "camMoveTo(0, '0_50_50_10_11', 300, 0, 100)",
        ]);
        expect(conversion.unresolved).toEqual(['cam_lookat(coord, 300, 0, 100);']);
    });

    it("lays out a projectile with RuneScript's delay, duration, peak (slope) and arc (offset)", () => {
        // Lost City quest_ikov ikov_dungeon.rs2 ikov_firewarriordoor; ~coord_projectile's duration is delay + length +
        // distance * step (projectile.rs2:25-29)
        const script = `[label,fireblast]
~coord_projectile(npc_coord, 0_41_154_22_14, fireblast_travel, 31, 31, 76, 32, 54, 128, 0);
projanim_map(0_41_154_20_14, 0_41_154_22_14, 133, 40, 36, 41, 61, 15, 11);
~coord_projectile(0_41_154_20_14, 0_41_154_22_14, 133, 43, 31, 51, 16, 0, 64, 5);
`;
        expect(codes(script, 'fireblast')).toEqual([
            "{ at: 0, projectile: { from: 'npc', to: { x: 2646, y: 9870, level: 0 }, gfx: 'fireblast_travel', startHeight: 31, endHeight: 31, delay: 76, duration: 130, slope: 32, offset: 128 } }",
            '{ at: 0, projectile: { from: { x: 2644, y: 9870, level: 0 }, to: { x: 2646, y: 9870, level: 0 }, gfx: 133, startHeight: 40, endHeight: 36, delay: 41, duration: 61, slope: 15, offset: 11 } }',
            '{ at: 0, projectile: { from: { x: 2644, y: 9870, level: 0 }, to: { x: 2646, y: 9870, level: 0 }, gfx: 133, startHeight: 43, endHeight: 31, delay: 51, duration: 61, slope: 16, offset: 64 } }',
        ]);
        expect(convertBlock(script, 'fireblast')!.unresolved).toEqual([
            '~coord_projectile(npc_coord, 0_41_154_22_14, fireblast_travel, 31, 31, 76, 32, 54, 128, 0);',
        ]);
    });

    it('lays out every camera block by its trigger and name, so two blocks of one name stay apart', () => {
        const script = `[label,lean_on_wall]
cam_reset;

[walktrigger,lean_on_wall]
p_delay(2);
cam_reset;
`;
        expect(convertAll(script).map(conversion => [conversion.block, conversion.length])).toEqual([
            ['[label,lean_on_wall]', 1],
            ['[walktrigger,lean_on_wall]', 4],
        ]);
    });
});
