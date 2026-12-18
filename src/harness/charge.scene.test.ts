import { findItem } from '@engine/config/config-handler';
import { spellByKey, spellMaxHit } from '@plugins/combat/core/spells';
import { ArenaStage, mageArenaOf } from '@plugins/world/mage-arena/state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Charge, from 2004scape's `charge.rs2` and live OSRS recordings: refused before the Mage Arena's staff is given;
 * cast, it charges the player with the recordings' animation, graphic and sound for seven minutes, and cannot be
 * cast again at once; charged, Saradomin Strike in Saradomin's cape and staff hits up to 30, not 20; and the charge
 * fades away with its line and sound. Charge sits below the fold of the spellbook, so the client scrolls it into
 * view before pressing it, as a player does.
 */
const id = (key: string): number => findItem(key)!.gameId;
const SPELLBOOK = 192;
const CHARGE = 41;
const RUNES = [
    { itemId: 554, amount: 10 }, // fire
    { itemId: 565, amount: 10 }, // blood
    { itemId: 556, amount: 10 }, // air
];

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe('Charge', () => {
    let scene: Scene;
    let time: Lockstep;
    let player: PlayerChannel;
    const self = () => scene.world.findPlayer(scene.username)!;
    const press = async (ticks = 2): Promise<Observation[]> => {
        await player.openTab(6);
        await time.advance(1);
        await player.scroll(`widget:${(SPELLBOOK << 16) | CHARGE}`);
        await player.click(`widget:${(SPELLBOOK << 16) | CHARGE}`);
        return (await time.advance(ticks)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 121 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { magic: 80 },
            equipment: { main_hand: id('rs:saradomin_staff'), back: id('rs:saradomin_cape') },
            inventory: RUNES,
        });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('can only be learnt in the Mage Arena', async () => {
        self().savedMetadata.mageArena = { stage: ArenaStage.PrayedAtStatue, casts: {} };
        expect(messages(await press())).toContain('This spell can only be learnt in the Mage Arena.');
        expect(self().inventory.amount(565)).toBe(10);
    });

    it('charges the player as the recordings show, for the runes and experience', async () => {
        self().savedMetadata.mageArena = { stage: ArenaStage.StaffGiven, casts: {} };
        const magic = self().skills.magic.exp;
        const seen = await press();
        expect(messages(seen)).toContain('You feel charged with magic power.');
        expect(seen.some(o => o.type === 'self.animation' && Number(o.id) === 811)).toBe(true);
        expect(seen.some(o => o.type === 'self.graphic' && Number(o.id) === 111 && Number(o.height) === 128)).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && Number(o.soundId) === 1651)).toBe(true);
        expect([554, 565, 556].map(rune => self().inventory.amount(rune))).toEqual([7, 7, 7]);
        expect(self().skills.magic.exp - magic).toBe(180);
        expect(mageArenaOf(self()).charge).toBeGreaterThan(690);
    });

    it('cannot be cast again while the charge is strong', async () => {
        expect(messages(await press())).toContain("You can't recast that yet, your current Charge is too strong.");
        expect(self().inventory.amount(565)).toBe(7);
    });

    it("takes Saradomin Strike to 30 in Saradomin's cape and staff, and only so", () => {
        const strike = spellByKey('rs:saradomin_strike')!;
        expect(spellMaxHit(self(), strike)).toBe(30);
        expect(spellMaxHit(self(), spellByKey('rs:claws_of_guthix')!)).toBe(20);
        self().unequipItem('back');
        expect(spellMaxHit(self(), strike)).toBe(20);
    });

    it('fades away with its line and sound', async () => {
        mageArenaOf(self()).charge = 2;
        const seen = (await time.advance(3)).observations;
        expect(messages(seen)).toContain('Your magical charge fades away.');
        expect(seen.some(o => o.type === 'message.PlaySound' && Number(o.soundId) === 1650)).toBe(true);
        expect(mageArenaOf(self()).charge).toBeUndefined();
        expect(spellMaxHit(self(), spellByKey('rs:saradomin_strike')!)).toBe(20);
    });
});
