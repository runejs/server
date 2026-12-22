import { findItem, soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** What the client is told to play as a player puts things on and takes them off (data/config/equip-sounds.json). */
describe('wearing and taking off', () => {
    const INVENTORY_TAB = 3;
    const EQUIPMENT_TAB = 4;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const soundsOf = (seen: Observation[]): number[] => seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
    const wear = async (key: string, option: string): Promise<number[]> => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, option);
        return soundsOf((await time.advance(2)).observations);
    };
    const takeOff = async (key: string): Promise<number[]> => {
        await player.openTab(EQUIPMENT_TAB);
        await time.advance(1);
        const name = findItem(key)!.name;
        // The worn items lie spread over their container: find this one by pointing at it
        for (let y = 210; y < 460; y += 14) {
            for (let x = 560; x < 730; x += 14) {
                const { menu } = await player.menuAt(x, y);
                if (menu.some(row => row.option === 'Remove' && row.text.includes(name))) {
                    await player.menuPick(x, y, 'Remove');
                    return soundsOf((await time.advance(2)).observations);
                }
            }
        }
        throw new Error(`${name} is not among the worn items`);
    };
    const sound = (kind: string) => soundId(`rs:sound/equip_${kind}`);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 108 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 70, defence: 40 },
            inventory: ['bronze_sword', 'abyssal_whip', 'iron_kiteshield', 'bronze_2h_sword', 'gold_ring', 'dragon_med_helm'].map(name =>
                gameId(`rs:${name}`),
            ),
        });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("plays the item's own sound, once", async () => {
        expect(await wear('rs:bronze_sword', 'Wield')).toEqual([sound('sword')]);
        expect(await wear('rs:iron_kiteshield', 'Wear')).toEqual([sound('shield')]);
        expect(await wear('rs:gold_ring', 'Wear')).toEqual([sound('fun')]);
    });

    it('plays only the new one on a swap, and when a two-handed sword puts the shield away', async () => {
        expect(await wear('rs:abyssal_whip', 'Wield')).toEqual([sound('whip')]);
        expect(await wear('rs:bronze_2h_sword', 'Wield')).toEqual([sound('sword')]);
        expect(self().inventory.has(gameId('rs:iron_kiteshield'))).toBe(true);
    });

    it('plays the same one on taking it off', async () => {
        expect(await takeOff('rs:bronze_2h_sword')).toEqual([sound('sword')]);
    });

    it('plays none for an item the player may not wear', async () => {
        expect(await wear('rs:dragon_med_helm', 'Wear')).toEqual([]);
    });
});
