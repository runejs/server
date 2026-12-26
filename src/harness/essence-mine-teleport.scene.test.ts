import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * A wizard's teleport into the Rune essence mine and the portal out, as the client gets them. OSRS recordings 75
 * (Aubury) and 91 (Sedridor) show the cast alike: "Senventior Disthine Molenko!", graphic 108 on the wizard and no
 * animation, area sound 127 at the wizard and 126 at the player 100 cycles on, each heard 10 tiles away, and graphic
 * 110 on the player at that delay. The portal's sound 200 plays once. Wizard Distentor and Wizard Cromperty have
 * a Teleport option in the 435 cache too, and it works once Rune Mysteries is done (Brimstail's is hooked as well,
 * but nothing spawns him yet). Their Talk-to asks too (2004scape's wizard_distentor and wizard_cromperty), and
 * Cromperty's teleportation block sends a player to the RPDT's depot in East Ardougne.
 */
const ESSENCE_MINE = { minX: 2880, maxX: 2943, minY: 4800, maxY: 4863 };
const inMine = (p: { x: number; y: number }) =>
    p.x >= ESSENCE_MINE.minX && p.x <= ESSENCE_MINE.maxX && p.y >= ESSENCE_MINE.minY && p.y <= ESSENCE_MINE.maxY;

/** A wizard who strolls keeps ahead of who walks after him, a tile a tick, until he stops; and his spell takes four ticks more. */
const CAUGHT_UP_WITHIN = 40;

const ofType = (observations: Observation[], type: string) => observations.filter(o => o.type === type);

describe('the essence mine teleport', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    /** The tick of the last curse on the player, and of their last teleport. */
    let cursed = 0;
    let gone = 0;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => ({ x: self().position.x, y: self().position.y });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3253, y: 3403 } });
        ({ player, time } = await scene.begin());
        self().setQuestProgress('rs:rune_mysteries', 'complete');
        await time.advance(2);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const { playGraphics, teleport } = self();
        jest.spyOn(self(), 'playGraphics').mockImplementation(graphic => {
            if (typeof graphic !== 'number' && graphic.id === 110) {
                cursed = scene.world.currentTick;
            }
            playGraphics.call(self(), graphic);
        });
        jest.spyOn(self(), 'teleport').mockImplementation((...to: Parameters<typeof teleport>) => {
            gone = scene.world.currentTick;
            return teleport.apply(self(), to);
        });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const teleportedBy = async (name: string): Promise<Observation[]> => {
        const wizard = (await player.look(10)).entities.find(e => e.type === 'npc' && e.name === name)!;
        expect(wizard).toBeDefined();
        await player.click(wizard.ref, 'Teleport');
        const seen: Observation[] = [];
        for (let tick = 0; tick < CAUGHT_UP_WITHIN && !inMine(at()); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return seen;
    };

    it('casts as the recordings show: the line, the graphics, the two area sounds once each, no wizard animation', async () => {
        const seen = await teleportedBy('Aubury');
        expect(inMine(at())).toBe(true);
        // OSRS 70, t855 to t859
        expect(gone - cursed).toBe(4);
        expect(ofType(seen, 'npc.chat').map(o => o.text)).toContain('Senventior Disthine Molenko!');
        expect(ofType(seen, 'npc.animation').filter(o => o.animation !== -1 && o.animation !== 65535)).toEqual([]);
        const area = ofType(seen, 'message.PlaySoundAtPosition');
        expect(area).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ soundId: 127, radius: 10, volume: 1, delay: 0 }),
                expect.objectContaining({ soundId: 126, radius: 10, volume: 1, delay: 100 }),
            ]),
        );
        expect(ofType(seen, 'message.PlaySound').filter(o => o.soundId === 125)).toEqual([]);
        expect(ofType(seen, 'self.graphic')).toContainEqual(expect.objectContaining({ id: 110, height: 124, delay: 100 }));
    });

    it('sends the player out by the portal as recorded: the line with the curse, and out with one sound the tick after', async () => {
        await time.advance(2);
        const portal = (await player.look(30)).entities
            .filter(e => e.type === 'object' && e.name === 'Portal')
            .sort((a, b) => Math.hypot(a.at.x - at().x, a.at.y - at().y) - Math.hypot(b.at.x - at().x, b.at.y - at().y))[0];
        // Beside it, inside the mine, so it is on screen
        self().teleport(new Position(portal.at.x - 1, portal.at.y, 0));
        await time.advance(2);
        const near = (await player.look(5)).entities.find(e => e.type === 'object' && e.name === 'Portal')!;
        await player.click(near.ref, 'Use');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 30 && inMine(at()); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(inMine(at())).toBe(false);
        seen.push(...(await time.advance(1)).observations);
        expect(ofType(seen, 'message.PlaySound').filter(o => o.soundId === 200)).toEqual([expect.objectContaining({ volume: 1 })]);
        expect(ofType(seen, 'message.ReceiveChatboxMessage').map(o => o.message)).toContain('You step through the portal...');
        // OSRS 70, t1029 and t1030: back in Aubury's shop
        expect(gone - cursed).toBe(1);
        expect(Math.max(Math.abs(at().x - 3253), Math.abs(at().y - 3401))).toBeLessThanOrEqual(2);
    });

    it.each([
        ['Wizard Distentor', { x: 2594, y: 3087, level: 0 }],
        ['Wizard Cromperty', { x: 2683, y: 3324, level: 0 }],
    ])('takes the player in from %s too', async (name, near) => {
        self().teleport(new Position(near.x, near.y, near.level));
        await time.advance(3);
        await teleportedBy(name);
        expect(inMine(at())).toBe(true);
    });

    it.each([
        ['Wizard Distentor', { x: 2594, y: 3087 }],
        ['Wizard Cromperty', { x: 2683, y: 3324 }],
    ])('takes the player in when %s is asked', async (name, near) => {
        self().teleport(new Position(near.x, near.y, 0));
        await time.advance(3);
        const wizard = (await player.look(8)).entities.find(e => e.type === 'npc' && e.name === name)!;
        await player.click(wizard.ref, 'Talk-to');
        await talkThrough(player, time, ['Can you teleport me to the Rune Essence?'], 60);
        for (let tick = 0; tick < 10 && !inMine(at()); tick++) {
            await time.advance(1);
        }
        expect(inMine(at())).toBe(true);
    });

    it("sends the player to the RPDT's depot through Cromperty's teleportation block", async () => {
        self().teleport(new Position(2683, 3324, 0));
        await time.advance(3);
        const wizard = (await player.look(8)).entities.find(e => e.type === 'npc' && e.name === 'Wizard Cromperty')!;
        await player.click(wizard.ref, 'Talk-to');
        const said = await talkThrough(
            player,
            time,
            ['So what have you invented?', 'Can I be teleported please?', 'Yes, that sounds good. Teleport me!'],
            80,
        );
        expect(said).toContain('teleportation block');
        for (let tick = 0; tick < 10 && at().x !== 2649; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual({ x: 2649, y: 3271 });
    });
});
