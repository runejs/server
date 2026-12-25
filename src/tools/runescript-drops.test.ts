import { UnreadableScript, parseBody, readDrops, scriptBlocks } from './runescript-drops';

const world = { npcType: 'goblin', procs: new Map() };

describe("reading 2004scape's drop scripts", () => {
    it('reads drops added outright, a clue left out, and one roll down its chain, members branches taken', () => {
        const read = readDrops(
            parseBody(`
                gosub(npc_death);
                if (npc_findhero = ^false) {
                    return;
                }
                obj_add(npc_coord, npc_param(death_drop), 1, ^lootdrop_duration);
                ~trail_easycluedrop(128, npc_coord);
                def_int $dropint = random(128);
                if ($dropint < 1) {
                    obj_add(npc_coord, coins, 1, ^lootdrop_duration);
                } else if ($dropint < 13) {
                    if (map_members = ^true) {
                        obj_add(npc_coord, bolt, ~random_range(2, 12), ^lootdrop_duration);
                    } else {
                        obj_add(npc_coord, coins, 10, ^lootdrop_duration);
                    }
                } else if ($dropint < 28) {
                    obj_add(npc_coord, ~randomherb, ^lootdrop_duration);
                } else if ($dropint < 30 & %itgronigen >= ^itgronigen_complete) {
                    obj_add(npc_coord, dragonstone, 1, ^lootdrop_duration);
                }
            `),
            world,
        );
        expect(read.drops).toEqual([
            { ref: { param: 'death_drop' }, amount: 1, chance: 'always' },
            { ref: { item: 'coins' }, amount: 1, chance: { hits: 1, of: 128, roll: 1 } },
            { ref: { item: 'bolt' }, amount: 2, amountMax: 12, chance: { hits: 12, of: 128, roll: 1 } },
            { ref: { proc: '~randomherb' }, amount: 1, chance: { hits: 15, of: 128, roll: 1 } },
        ]);
        expect(read.notes).toEqual([
            "its easy clue scroll (1/128) left out: who has one is set by tip.it's pages of October 2006",
            'a drop for itgronigen at itgronigen_complete left out',
        ]);
    });

    it('reads a shared table that returns its drop, a return ending only its own share of the roll', () => {
        const read = readDrops(
            parseBody(`
                def_int $random = 0;
                if (inv_total(worn, ring_of_wealth) > 0 & map_members = ^true) {
                    $random = random(65);
                } else {
                    $random = randominc(127);
                }
                if ($random < 32) {
                    return (uncut_sapphire, 1);
                } else if ($random < 33) {
                    if (map_members = ^true) {
                        return (rune_javelin, 5);
                    }
                } else if ($random < 37) {
                    return (~megararetable);
                }
            `),
            world,
        );
        expect(read.drops.map(({ ref, amount, chance }) => [ref, amount, chance])).toEqual([
            [{ item: 'uncut_sapphire' }, 1, { hits: 32, of: 128, roll: 1 }],
            [{ item: 'rune_javelin' }, 5, { hits: 1, of: 128, roll: 1 }],
            [{ proc: '~megararetable' }, 1, { hits: 4, of: 128, roll: 1 }],
        ]);
    });

    it('reads a handler that jumps to its label, and a name that starts with a digit', () => {
        const [handler, label] = scriptBlocks(
            '[ai_queue3,goblin_armed] @goblin_drops; //lvl 5\n\n[label,goblin_drops]\nobj_add(npc_coord, 3dose1defense, 1, ^lootdrop_duration);\n',
        );
        expect(parseBody(handler.header + handler.body)).toEqual([{ kind: 'jump', label: 'goblin_drops' }]);
        expect(readDrops(parseBody(label.body), world).drops).toEqual([{ ref: { item: '3dose1defense' }, amount: 1, chance: 'always' }]);
    });

    it('refuses what it cannot read whole, rather than reading part of it', () => {
        expect(() => readDrops(parseBody('if (stat(attack) > 50) { obj_add(npc_coord, coins, 1, 0); }'), world)).toThrow(UnreadableScript);
        // A drop after a share of the roll has returned would be read for the whole roll
        expect(() =>
            readDrops(parseBody('def_int $r = random(4); if ($r < 2) { return; } obj_add(npc_coord, coins, 1, 0);'), world),
        ).toThrow(UnreadableScript);
    });
});
