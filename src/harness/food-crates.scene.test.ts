import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/** The back room of Wydin's food store in Port Sarim, its crates of food searched as recorded (OSRS 465 t7190 to t7505). */
describe("the crates in Wydin's back room", () => {
    const CRATES = [
        { id: 15030, from: { x: 3011, y: 3204 }, name: 'potato', many: 'potatoes', item: 1942 },
        { id: 15031, from: { x: 3010, y: 3204 }, name: 'cabbage', many: 'cabbages', item: 1965 },
        { id: 15032, from: { x: 3009, y: 3208 }, name: 'raw chicken', many: 'raw chickens', item: 2138 },
    ];
    const HANDS_IN = 832;
    const PICKED = 2582;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 37 });
        scene.placePlayer({ at: CRATES[0].from });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Searches the crate and answers; everything the client is told from the click on. */
    const search = async ({ id, from, name }: (typeof CRATES)[number], answer: string): Promise<{ seen: Observation[]; asked: number }> => {
        self().teleport(new Position(from.x, from.y, 0));
        await time.advance(2);
        const crate = (await player.look(3)).entities.find(each => each.type === 'object' && each.id === id)!;
        await player.click(crate.ref, 'Search');
        const seen: Observation[] = [];
        const talk = new Conversation(player, time);
        const isAsked = async () => (await talk.text()).includes(`Do you want to take a ${name}?`);
        for (let tick = 0; tick < 12 && !(await isAsked()); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        const asked = time.tick;
        // Not by Conversation.click, which lets the tick go by that is asked for here
        await player.click((await talk.widgets()).find(({ text }) => text === answer)!.ref);
        seen.push(...(await time.advance(3)).observations);
        return { seen, asked };
    };
    const saidAt = (seen: Observation[], line: string) =>
        seen.find(({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === line)?.tick;

    it.each(CRATES)('offers one $name four ticks after the search, and gives it', async crate => {
        const { seen, asked } = await search(crate, 'Yes.');
        expect(asked - saidAt(seen, `There are a lot of ${crate.many} in the crate.`)!).toBe(4);
        const taken = saidAt(seen, `You take a ${crate.name}.`)!;
        expect(seen.find(({ type, id }) => type === 'self.animation' && id === HANDS_IN)!.tick).toBe(taken);
        expect(seen.find(({ type, soundId }) => type === 'message.PlaySound' && soundId === PICKED)!.tick).toBe(taken);
        expect(self().inventory.amount(crate.item)).toBe(1);
    });

    it('gives none to who says no, nor to who has no room', async () => {
        const { seen } = await search(CRATES[0], 'No.');
        expect(saidAt(seen, 'You take a potato.')).toBeUndefined();
        while (self().inventory.hasSpace()) {
            self().inventory.add(CRATES[1].item);
        }
        const full = await search(CRATES[0], 'Yes.');
        expect(saidAt(full.seen, 'You do not have enough free space to take a potato.')).toBeDefined();
        expect(self().inventory.amount(CRATES[0].item)).toBe(1);
    });
});
