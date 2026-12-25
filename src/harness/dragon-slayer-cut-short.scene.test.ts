import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * Elvarg's fight cut short in every way a player's can be: a teleport, being taken out of the world, a window shut, and a death, in the
 * middle of it and as she falls. She is the world's own, so she stays; the player stands free, and the quest is where it was, or done if
 * they killed her. What two players at her get is dragon-slayer-two-players.scene.
 */
describe('Elvarg, cut short', () => {
    const QUEST = 'rs:dragon_slayer';
    const SAILED_TO_CRANDOR = 9;
    const IN_HER_LAIR = { x: 2850, y: 9636 };
    const OUTSIDE = { x: 2846, y: 9636 };
    const LAIR = { x1: 2847, y1: 9628, x2: 2863, y2: 9646 };
    const RUNE_SCIMITAR = 1333;
    const RESPAWN = 100;
    const DEATH = 6;

    let scene: Scene;
    let time: Lockstep;
    let fighter: Fighter;

    const elvargs = (): Npc[] => scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.key === 'rs:elvarg');
    const isElvarg = (seen: EntityView) => seen.type === 'npc' && seen.name === 'Elvarg';
    const stage = () => {
        const quest = fighter.player.getQuest(QUEST);
        return quest.complete ? 'complete' : quest.progress;
    };
    const inLair = () => {
        const { x, y } = fighter.stands();
        return x >= LAIR.x1 && x <= LAIR.x2 && y >= LAIR.y1 && y <= LAIR.y2;
    };
    const wait = async (ticks: number) => {
        for (let tick = 0; tick < ticks; tick++) {
            if (fighter.online) {
                fighter.heal();
            }
            await time.advance(1);
        }
    };
    /** In her lair, she alive and at them. */
    const fightsHer = async (): Promise<Npc> => {
        if (!inLair()) {
            fighter.player.teleport(new Position(IN_HER_LAIR.x, IN_HER_LAIR.y, 0));
        }
        await wait(3);
        for (let tick = 0; tick < RESPAWN + 20 && elvargs().length === 0; tick++) {
            await wait(1);
        }
        for (let tick = 0; tick < 30 && !fighter.stands().foes.includes('rs:elvarg'); tick += 3) {
            await fighter.clicks('Attack', isElvarg);
            await wait(3);
        }
        expect(fighter.stands().foes).toContain('rs:elvarg');
        return elvargs()[0];
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 613, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: LUMBRIDGE });
        scene.placeSecondPlayer({
            at: IN_HER_LAIR,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 },
            quests: { [QUEST]: SAILED_TO_CRANDOR },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: RUNE_SCIMITAR, off_hand: gameId('rs:anti_dragon_shield') },
            inventory: teleportRunes(),
        });
        const begun = await scene.begin();
        ({ time } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await wait(2);
        expect(elvargs()).toHaveLength(1);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    // Each test stands by itself, whatever became of the one before
    beforeEach(async () => {
        if (!fighter.online) {
            await fighter.comesBack();
        }
    });

    it('is left behind by a teleport, in her own lair', async () => {
        const elvarg = await fightsHer();
        await fighter.teleports();
        await wait(3);
        const at = fighter.stands();
        expect(Math.abs(at.x - VARROCK.x) + Math.abs(at.y - VARROCK.y)).toBeLessThan(8);
        expect(at).toMatchObject({ held: false, foes: [] });
        expect(elvargs()).toEqual([elvarg]);
        expect(stage()).toBe(SAILED_TO_CRANDOR);
    }, 240_000);

    it('goes on with nobody when the player is taken out of the world, who comes back where they stood', async () => {
        await fightsHer();
        await fighter.isTakenOut();
        await wait(3);
        expect(elvargs().map(each => combatStateOf(each).target)).toEqual([null]);
        await fighter.comesBack();
        expect(inLair()).toBe(true);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
        expect(stage()).toBe(SAILED_TO_CRANDOR);
    }, 300_000);

    it('fights on with a player whose window is shut, and with the one who logs in again', async () => {
        const elvarg = await fightsHer();
        await fighter.isStruckAt();
        const left = fighter.player;
        await fighter.shutsTheWindow();
        await wait(2);
        expect(fighter.online).toBe(left);
        expect(combatStateOf(elvarg).target).toBe(left);
        await fighter.comesBack();
        expect(fighter.player).not.toBe(left);
        await wait(2);
        expect(inLair()).toBe(true);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false, foes: ['rs:elvarg'] });
        expect(stage()).toBe(SAILED_TO_CRANDOR);
    }, 300_000);

    it('sends a player she kills back to Lumbridge, free, with the quest still to do', async () => {
        await fightsHer();
        await fighter.dies();
        expect(fighter.stands()).toMatchObject({ ...LUMBRIDGE, shared: true, held: false, foes: [] });
        // Dying on Crandor loses the ship, not the map: dragon-slayer-other-ways.scene has what follows
        expect(stage()).not.toBe('complete');
        expect(elvargs()).toHaveLength(1);
    }, 240_000);

    it('is slain for good by a player whose window is shut as she falls', async () => {
        fighter.player.setQuestProgress(QUEST, SAILED_TO_CRANDOR);
        const shield = gameId('rs:anti_dragon_shield');
        if (!fighter.player.isItemEquipped(shield)) {
            fighter.player.giveItem('rs:anti_dragon_shield');
        }
        const elvarg = await fightsHer();
        await fighter.isStruckAt();
        dealDamage(elvarg, { damage: 500, source: fighter.player });
        await time.advance(1);
        expect(isDying(elvarg)).toBe(true);
        await fighter.shutsTheWindow();
        await wait(DEATH);
        await fighter.untilGone();
        await fighter.comesBack();
        expect(stage()).toBe('complete');
        expect(fighter.stands()).toMatchObject({ ...OUTSIDE, shared: true, held: false });
        expect(fighter.player.getQuestPoints()).toBe(2);
    }, 300_000);
});
