import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { appearanceBlock } from '@engine/world/actor/player/sync/player-sync-task';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The stand animation an appearance block carries: past the body slots (a byte if empty, else a short) and colours. */
const standOf = (block: Uint8Array): number => {
    let at = 3; // gender, skull, prayer icon
    for (let slot = 0; slot < 12; slot++) {
        at += block[at] === 0 ? 1 : 2;
    }
    at += 5; // colours
    return (block[at] << 8) | block[at + 1];
};

const COMBAT_TAB = 0;
const SPEAR_TAB = 87;
// The Jagex sequences these weapons were given: banner ready, spike and block; scythe, staff and Recruitment Drive's fox
const BANNER = { stand: 1421, attack: 1428, block: 1429 };
const NEW_ANIMATIONS = [1421, 1422, 1427, 1428, 1429, 435, 437, 438, 847, 413, 415, 813, 2257, 2258];

/**
 * Weapons the equipment fill left without a style or animations, given them from Jagex's own sequence names: a
 * banner fights from the spear's tab with its own stances, stands as a banner bearer and strikes with the banner's
 * spike; the fox is carried in Recruitment Drive's stance; every animation given is one the client has.
 */
describe('weapons given a style and animations by name', () => {
    const AT = { x: 3222, y: 3218 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    const id = (key: string) => findItem(key)!.gameId;
    const self = () => scene.world.findPlayer(scene.username)!;
    const wield = async (key: string) => {
        await player.openTab(3);
        await time.advance(1);
        const ref = `item:${self().inventory.findIndex(id(key))}`;
        const option = (await player.menuFor(ref)).options.find(each => each === 'Wield' || each === 'Wear')!;
        await player.click(ref, option);
        await time.advance(2);
    };

    let combatTab: number | undefined;
    let bannerStand: number;
    let seen: Observation[];
    let foxStand: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 },
            inventory: [id('rs:banner'), id('rs:fox')],
        });
        goblin = await scene.spawnNpc('rs:goblin', { x: AT.x + 2, y: AT.y }, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        // Enough to outlast the fight; the hit block carries hitpoints as a byte
        setHitpoints(goblin, 200);

        await wield('rs:banner');
        combatTab = (await player.interfaces()).interfaces.tabs[COMBAT_TAB];
        bannerStand = standOf(appearanceBlock(self()).flipWriter());
        const target = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === goblin.worldIndex)!;
        await player.click(target.ref, 'Attack');
        seen = [];
        for (let tick = 0; tick < 12 && !seen.some(seenStrike); tick += 4) {
            seen.push(...(await time.advance(4)).observations);
        }

        await wield('rs:fox');
        foxStand = standOf(appearanceBlock(self()).flipWriter());
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    const seenStrike = (observation: Observation) => observation.type === 'self.animation' && observation.id === BANNER.attack;

    it('gives a banner the spear tab, its stances its own', () => {
        expect(combatTab).toBe(SPEAR_TAB);
        expect(findItem('rs:banner')!.equipmentData.weaponInfo?.style).toBe('banner');
    });

    it('stands a banner bearer as a banner bearer', () => {
        expect(bannerStand).toBe(BANNER.stand);
    });

    it("strikes with the banner's spike", () => {
        expect(seen.some(seenStrike)).toBe(true);
    });

    it("carries the fox in Recruitment Drive's stance", () => {
        expect(foxStand).toBe(2257);
    });

    it.each(NEW_ANIMATIONS)('has animation %i in the client', async animation => {
        expect((await player.animation(animation)).exists).toBe(true);
    });
});
