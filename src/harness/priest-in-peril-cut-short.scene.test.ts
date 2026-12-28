import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * The temple guardian's fight cut short in every way a player's can be: a teleport, being taken out of the world, a window shut, a death,
 * and another player who wants him too. He is the world's own: he stays, or comes back, and his death counts for the one who killed him,
 * their window shut or not.
 */
describe('The temple guardian, cut short', () => {
    const QUEST = 'rs:priest_in_peril';
    const AGREED_TO_KILL_DOG = 2;
    const KILLED_DOG = 3;
    const BY_HIM = { x: 3405, y: 9903 };
    const RUNE_SCIMITAR = 1333;
    const RESPAWN = 100;
    const GUARDIAN = 'rs:temple_guardian';

    let scene: Scene;
    let time: Lockstep;
    let bystander: PlayerChannel;
    let fighter: Fighter;

    const one = () => scene.world.findPlayer(scene.username)!;
    const guardians = (): Npc[] => scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.key === GUARDIAN && !isDying(npc));
    const isGuardian = (seen: EntityView) => seen.type === 'npc' && seen.name === 'Temple guardian';
    const stage = () => fighter.player.getQuest(QUEST).progress;
    const wait = async (ticks: number) => {
        for (let tick = 0; tick < ticks; tick++) {
            if (fighter.online) {
                fighter.heal();
            }
            await time.advance(1);
        }
    };
    const fightsHim = async (): Promise<Npc> => {
        for (let tick = 0; tick < RESPAWN + 20 && guardians().length === 0; tick++) {
            await wait(1);
        }
        // Where he has wandered to: from a fixed tile he may be behind a wall
        const { x, y } = guardians()[0].position;
        fighter.player.teleport(new Position(x, y, 0));
        await wait(3);
        for (let tries = 0; tries < 10 && !fighter.stands().foes.includes(GUARDIAN); tries++) {
            await fighter.clicks('Attack', isGuardian);
            await wait(4);
        }
        expect(fighter.stands().foes).toEqual([GUARDIAN]);
        return guardians()[0];
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 641, leaveOutNpcSpawns: [] });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 };
        scene.placePlayer({
            at: LUMBRIDGE,
            skills,
            quests: { [QUEST]: AGREED_TO_KILL_DOG },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        scene.placeSecondPlayer({
            at: BY_HIM,
            skills,
            quests: { [QUEST]: AGREED_TO_KILL_DOG },
            settings: { autoRetaliateEnabled: false },
            // Bare hands: he is not to fall before he is told to
            inventory: teleportRunes(),
        });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await wait(2);
        expect(guardians()).toHaveLength(1);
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

    it('is left behind by a teleport', async () => {
        await fightsHim();
        await fighter.teleports();
        const { x, y, held, foes } = fighter.stands();
        expect(Math.abs(x - VARROCK.x) + Math.abs(y - VARROCK.y)).toBeLessThan(8);
        expect([held, foes, guardians().length, stage()]).toEqual([false, [], 1, AGREED_TO_KILL_DOG]);
    }, 240_000);

    it('fights nobody once the player is taken out of the world, who comes back where they stood', async () => {
        await fightsHim();
        await fighter.isTakenOut();
        await wait(3);
        expect(guardians().map(guardian => combatStateOf(guardian).target)).toEqual([null]);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
        expect(fighter.stands().y).toBeGreaterThan(9000);
        expect(stage()).toBe(AGREED_TO_KILL_DOG);
    }, 240_000);

    it('fights on with a player whose window is shut, and with the one who logs in again', async () => {
        await fightsHim();
        await fighter.isStruckAt();
        const left = fighter.player;
        await fighter.shutsTheWindow();
        await wait(2);
        expect(fighter.online).toBe(left);
        await fighter.comesBack();
        await wait(2);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false, foes: [GUARDIAN] });
    }, 240_000);

    it('is not to be had by a second player meanwhile', async () => {
        const guardian = await fightsHim();
        const said = jest.spyOn(one().outgoingPackets, 'chatboxMessage');
        one().teleport(guardian.position.copy());
        await wait(3);
        const ref = async () => {
            for (let tries = 0; tries < 24; tries++) {
                const found = (await bystander.look(12)).entities.find(isGuardian);
                const menu = found ? await bystander.menuFor(found.ref).catch(() => null) : null;
                if (found && menu?.menu.some(row => row.option.startsWith('Attack'))) {
                    return found.ref;
                }
                await bystander.camera('left', 20);
                await wait(1);
            }
            throw new Error('The guardian never came within reach.');
        };
        const found = await ref();
        // He is the one's who has struck him, not the one's he is after
        dealDamage(guardian, { damage: 1, source: fighter.player });
        await wait(1);
        await bystander.click(found, 'Attack');
        await wait(3);
        expect(said.mock.calls.map(([line]) => line)).toContain('Someone else is fighting that.');
        said.mockRestore();
        one().teleport(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0));
        await wait(2);
    }, 240_000);

    it('sends a player he kills back to Lumbridge, free, with the quest where it was', async () => {
        await fighter.dies();
        expect(fighter.stands()).toMatchObject({ ...LUMBRIDGE, shared: true, held: false, foes: [] });
        expect([stage(), guardians().length]).toEqual([AGREED_TO_KILL_DOG, 1]);
    }, 180_000);

    it('is dead for the one who killed him, their window shut as he falls', async () => {
        const guardian = await fightsHim();
        await fighter.isStruckAt();
        dealDamage(guardian, { damage: 200, source: fighter.player });
        await time.advance(1);
        await fighter.shutsTheWindow();
        await fighter.untilGone();
        await fighter.comesBack();
        expect(stage()).toBe(KILLED_DOG);
        expect(one().getQuest(QUEST).progress).toBe(AGREED_TO_KILL_DOG);
    }, 240_000);
});
