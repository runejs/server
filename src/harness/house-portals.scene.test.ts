import { gameId } from '@engine/config/item-keys';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A house's portal chamber through the client: a frame directed at a place for a hundred casts' runes, walked through, and empty again when taken out. */
describe("a house's portal chamber", () => {
    const CHAMBER = { x: 0, y: 1 };
    const FOCUS = 13640;
    const Portal = { frame: 13636, camelot: 13618 };
    const CAMELOT = { x: 2757, y: 3478 };
    const [LAW, AIR] = ['rs:law_rune', 'rs:air_rune'];

    let scene: Scene;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const magic = (): number => home.self.skills.get('magic').exp;
    const runes = (): number[] => [LAW, AIR].map(key => home.held(key));
    const direct = async (...choices: string[]): Promise<void> => {
        await home.use(FOCUS, 'Direct-portal');
        for (const choice of choices) {
            await home.choose(choice);
        }
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1915 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 60, magic: 45 },
            inventory: [
                { itemId: gameId(LAW), amount: 150 },
                { itemId: gameId(AIR), amount: 499 },
            ],
        });
        const begun = await scene.begin();
        time = begun.time;
        home = new AtHome(scene, begun.player, time);
        await home.settle(
            [{ kind: 'portal_chamber', ...CHAMBER, turn: 0, pieces: { portal_1: 'teak_portal', focus: 'teleport_focus' } }],
            true,
        );
        await home.standIn(CHAMBER, { x: 3, y: 2 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a hundred casts of runes, all at once or none', async () => {
        await direct('Portal 1', 'More...', 'Camelot Portal');
        expect(await home.chat()).toContain('You do not have the required runes to build this portal.');
        expect(runes()).toEqual([150, 499]);
        expect(await home.see(Portal.frame)).toHaveLength(1);
        home.self.giveItem(AIR);
        const before = magic();
        await direct('Portal 1', 'More...', 'Camelot Portal');
        expect(runes()).toEqual([50, 0]);
        expect(magic() - before).toBeCloseTo(277.5);
        expect(await home.see(Portal.camelot)).toHaveLength(1);
        expect(house().rooms[1].directed).toEqual({ portal_1: 'camelot' });
    });

    it('needs a frame to direct', async () => {
        await direct('Portal 2');
        expect(await home.chat()).toContain('You must build a portal frame first!');
    });

    it('takes whoever walks in to Camelot, and leaves the house behind', async () => {
        await home.use(Portal.camelot, 'Enter');
        await home.until(() => home.self.position.x < 6000);
        const { x, y } = home.self.position;
        expect(Math.max(Math.abs(x - CAMELOT.x), Math.abs(y - CAMELOT.y))).toBeLessThanOrEqual(2);
        expect(home.self.arena).toBeNull();
    });

    it('leads nowhere once its frame is taken out', async () => {
        await home.settle(house().rooms.slice(1), true);
        await home.standIn(CHAMBER, { x: 3, y: 2 });
        expect(await home.see(Portal.camelot)).toHaveLength(1);
        await home.use(Portal.camelot, 'Remove');
        await home.choose('Yes');
        await time.advance(2);
        expect(await home.see(Portal.camelot, Portal.frame)).toEqual([]);
        expect(house().rooms[1]).toMatchObject({ pieces: { focus: 'teleport_focus' }, directed: {} });
    });
});
