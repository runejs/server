import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setSpecialArmed } from '@plugins/combat/core/specials';
import { spellByKey } from '@plugins/combat/core/spells';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Traveller, placeSupports } from './util/waterbirth';

/**
 * The door-supports under Waterbirth Island (world/fremennik/door-supports.plugin.ts): any blow brings one down for 49 ticks, but not
 * from the path it stands in the way of.
 */
const BLOCKING_OBJECT = 8967;
const SHORTBOW = 841;
const RUNE_THROWNAXE = 805;
const PROPPED = 'This door is propped securely shut from this side...';
/** Where each path ends, before its door, and the floor of the room within. */
const BEFORE = { south: [2545, 10140], west: [2542, 10143], north: [2545, 10146], within: [2544, 10143] } as const;
type Side = 'south' | 'west' | 'north';

describe('the door-supports', () => {
    let scene: Scene;
    let time: Lockstep;
    let player: Traveller;
    let supports: Record<Side, Npc>;
    let standing: Record<Side, string>;

    const blocks = ({ position }: Npc): boolean => !!scene.world.findObjectAtLocation(player.me, BLOCKING_OBJECT, position).object;
    const isUp = (side: Side): boolean => supports[side].key === standing[side] && blocks(supports[side]);
    const allUp = () => player.until('every door to stand', () => (Object.keys(standing) as Side[]).every(isUp));

    const stand = async (where: keyof typeof BEFORE, hand?: { itemId: number; amount: number }, ammunition?: number) => {
        await allUp();
        const { me } = player;
        me.equipment.clear();
        if (hand) {
            me.equipment.set(3, hand);
        }
        if (ammunition) {
            me.equipment.set(13, { itemId: ammunition, amount: 50 });
        }
        me.updateBonuses();
        me.teleport(new Position(BEFORE[where][0], BEFORE[where][1], 0));
        player.heard.length = 0;
        await time.advance(3);
    };
    /** The tick the client first shows a support as this NPC. */
    const seenAs = async (side: Side, id: number): Promise<number> => {
        for (let ticks = 0; ticks < 60; ticks++) {
            const { entities } = await player.client.look(8);
            if (entities.some(entity => entity.type === 'npc' && entity.index === supports[side].worldIndex && entity.id === id)) {
                return scene.world.currentTick;
            }
            await time.advance(1);
        }
        throw new Error(`the ${side} door never showed as ${id}`);
    };
    const cast = async (side: Side) => {
        await player.client.openTab(6);
        await time.advance(1);
        await player.client.click(`widget:${(192 << 16) | spellByKey('rs:wind_strike')!.button}`);
        await player.clickNpc(supports[side], 'Cast');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2440 });
        supports = await placeSupports(scene);
        standing = { south: supports.south.key, west: supports.west.key, north: supports.north.key };
        scene.placePlayer({
            at: { x: 2544, y: 10143 },
            skills: { ranged: 60, magic: 60, hitpoints: 60 },
            inventory: [
                { itemId: 556, amount: 100 },
                { itemId: 558, amount: 100 },
            ],
        });
        const begun = await scene.begin();
        time = begun.time;
        player = new Traveller(scene.world.findPlayer(scene.username)!, begun.player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(['south', 'west', 'north'] as const)('hold out against one before the %s door', async side => {
        await stand(side, { itemId: SHORTBOW, amount: 1 }, 882);
        await player.clickNpc(supports[side], 'Destroy');
        await time.advance(3);
        expect(player.heard).toEqual([PROPPED]);
        await cast(side);
        await time.advance(5);
        expect(player.heard).toEqual([PROPPED, PROPPED]);
        expect(isUp(side)).toBe(true);
    });

    it.each([
        ['north', 'west'],
        ['south', 'west'],
        ['west', 'north'],
        ['west', 'south'],
    ] as const)('from the %s path an arrow brings the %s door down', async (from, side) => {
        await stand(from, { itemId: SHORTBOW, amount: 1 }, 882);
        await player.clickNpc(supports[side], 'Destroy');
        const stands = supports[side].id;
        const [falls, lies, isBack] = [await seenAs(side, stands + 1), await seenAs(side, stands + 2), await seenAs(side, stands)];
        expect(player.at.slice(0, 2)).toEqual([...BEFORE[from]]);
        expect([lies - falls, isBack - lies]).toEqual([3, 49]);
        // It is not fought on, up again
        await time.advance(10);
        expect(isUp(side)).toBe(true);
    });

    it('come down to a spell', async () => {
        await stand('west');
        await cast('north');
        await player.until('the door to fall', () => !isUp('north'), 12);
    });

    it.each(['south', 'west', 'north'] as const)('from within a bare hand is enough for the %s door, and the way is free', async side => {
        await stand('within');
        await player.clickNpc(supports[side], 'Destroy');
        await player.until('the way to be free', () => !blocks(supports[side]), 20);
        await player.walk([...BEFORE[side]]);
        expect(player.heard).toEqual([]);
    });

    it.each(['north', 'south'] as const)('all come down to one rune thrownaxe that springs from door to door, from the %s', async from => {
        await stand(from, { itemId: RUNE_THROWNAXE, amount: 10 });
        setSpecialArmed(player.me, true);
        await player.clickNpc(supports.west, 'Destroy');
        await player.until('every way to be free', () => Object.values(supports).every(npc => !blocks(npc)), 20);
        await player.walk([...BEFORE.within]);
    });
});
