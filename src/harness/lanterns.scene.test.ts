import { gameId } from '@engine/config/item-keys';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * Lanterns put together, filled at the chemist's still in Rimmington, lit and put out (items/lanterns.plugin.ts, items/lights.plugin.ts),
 * with the lines and the sound OSRS records.
 */
const STILL = { x: 2937, y: 3210 };
const LIT_SOUND = 3226;

describe('lanterns at the still in Rimmington', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const give = async (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(key));
        await time.advance(2);
    };
    const lines = (seen: Observation[]) =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    const on = async (used: number, ref: string): Promise<Observation[]> => {
        await player.click(`item:${used}`, 'Use');
        await time.advance(1);
        const use = (await player.menuFor(ref)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(ref, use.option);
        return (await time.advance(3)).observations;
    };
    const still = async (): Promise<string> =>
        (await player.look(6)).entities.find(({ type, at }) => type === 'object' && at.x === STILL.x && at.y === STILL.y)!.ref;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1708 });
        scene.placePlayer({ at: { x: 2937, y: 3209 }, skills: { firemaking: 49, crafting: 49 } });
        ({ player, time } = await scene.begin());
        await player.openTab(3);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each([
        ['rs:candle', 'rs:candle_lanterns', 'rs:candle_lantern', 'You place the unlit candle inside the lantern.'],
        ['rs:oil_lamp:4525', 'rs:oil_lantern_frame', 'rs:empty_oil_lantern', 'You place the oil lamp inside its metal frame.'],
        ['rs:lantern_lens', 'rs:bullseye_lanterns', 'rs:bullseye_lantern', 'You fashion the lens onto the lantern.'],
    ])('are made of %s and %s', async (part, frame, made, line) => {
        await give(part, frame);
        expect(lines(await on(0, 'item:1'))).toContain(line);
        expect(held()).toEqual([gameId(made)]);
    });

    it('take one tar for one filling, and give the lens back for a sapphire', async () => {
        await give('rs:bullseye_lantern', 'rs:swamp_tar', 'rs:sapphire', 'rs:tinderbox');
        expect(lines(await on(0, await still()))).toEqual(['You will have to make some oil in the still first.']);
        expect(lines(await on(1, await still()))).toEqual(['You refine some swamp tar into lamp oil.']);
        expect(held()).not.toContain(gameId('rs:swamp_tar'));
        expect(lines(await on(0, await still()))).toEqual(['You put some oil in the lantern.']);
        expect(held()).toContain(gameId('rs:bullseye_lantern:4548'));
        expect(lines(await on(0, await still()))).not.toContain('You put some oil in the lantern.');
        expect(lines(await on(2, 'item:0'))).toEqual(['You replace the lantern lens with a sapphire.']);
        expect(held().sort()).toEqual(['rs:sapphire_lantern', 'rs:lantern_lens', 'rs:tinderbox'].map(gameId).sort());
        const lit = await on(3, 'item:0');
        expect(lines(lit)).toEqual(['You light the lantern.']);
        expect(lit.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === LIT_SOUND)).toBe(true);
        await player.click('item:0', 'Extinguish');
        expect(lines((await time.advance(2)).observations)).toEqual(['You extinguish the lantern.']);
        expect(held()).toContain(gameId('rs:sapphire_lantern'));
    });

    it('want the level', async () => {
        await give('rs:mining_helmet:5014', 'rs:tinderbox');
        expect(lines(await on(1, 'item:0'))).toEqual(['You need a Firemaking level of at least 65 to light this.']);
        trainedTo(self(), 'firemaking', 65);
        const lit = await on(1, 'item:0');
        expect(lines(lit)).toEqual(["You light the helmet's lamp."]);
        expect(lit.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === LIT_SOUND)).toBe(true);
    });
});
