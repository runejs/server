import type { Npc } from '@engine/world/actor/npc';
import { isPerforming } from '@engine/world/actor/player/cutscene/runner';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { standDown } from '@plugins/combat/core/turn-on';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * The Khazard fights cut short in every way a player's can be: a teleport, being taken out of the world (as the creature is let out, and
 * later), a window shut, a death, and another player at the same fight. The creatures are the world's own: whatever happens, none is left
 * in a scene nobody plays, none is one too many for good, the player stands free with the quest where it was, and the fight can be had
 * again from the arena's door.
 */
describe('The Khazard fights, cut short', () => {
    const QUEST = 'rs:fight_arena';
    const SENT_TO_JAIL = 9;
    const DEFEATED_SCORPION = 10;
    const DEFEATED_BOUNCER = 11;
    const FREED_SERVILS = 12;
    const DEFEATED_GENERAL = 13;
    const OGRE_FIGHT = 6;
    const IN_THE_ARENA = { x: 2603, y: 3155 };
    const RUNE_SCIMITAR = 1333;
    const [OGRE, SCORPION, BOUNCER, GENERAL] = ['rs:khazard_ogre', 'rs:khazard_scorpion', 'rs:bouncer', 'rs:general_khazard'];

    let scene: Scene;
    let time: Lockstep;
    let bystander: PlayerChannel;
    let fighter: Fighter;

    const one = () => scene.world.findPlayer(scene.username)!;
    /** Those by the arena: the General stands on the top floor of his house as well. */
    const all = (key: string): Npc[] =>
        scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.key === key && npc.position.level === 0 && !isDying(npc));
    const isArenaDoor = (seen: EntityView) => seen.type === 'object' && seen.id === 82;
    const stage = () => fighter.player.getQuest(QUEST).progress;
    const wait = async (ticks: number) => {
        for (let tick = 0; tick < ticks; tick++) {
            if (fighter.online) {
                fighter.heal();
            }
            await time.advance(1);
        }
    };
    const at = async (progress: number) => {
        fighter.player.setQuestProgress(QUEST, progress);
        fighter.player.teleport(new Position(IN_THE_ARENA.x, IN_THE_ARENA.y, 0));
        await wait(3);
    };
    /** Out through the arena's door, where the guard stops them and the next fight is called. */
    const isStoppedAtTheDoor = async () => {
        await fighter.clicks('Open', isArenaDoor);
        await talkThrough(fighter.channel, time, [], 60);
    };
    /** In the fight, and not still on the way back from the door to a scene that lets another creature out. */
    const fights = (key: string) => {
        const { lock, delayManager } = fighter.player;
        return fighter.stands().foes.includes(key) && !lock.has('cutscene') && !delayManager.isDelayed();
    };
    const isFought = async (key: string): Promise<Npc> => {
        for (let tick = 0; tick < 40 && !fights(key); tick++) {
            await wait(1);
        }
        expect(fighter.stands().foes).toContain(key);
        return all(key)[0];
    };
    const fightAgain = async (key: string): Promise<void> => {
        await isStoppedAtTheDoor();
        await isFought(key);
    };
    /** One that is out goes for whoever comes by of its own accord, and the door then lets out a second: the scorpion back to be let out. */
    const cageAgain = () => {
        for (const scorpion of all(SCORPION)) {
            standDown(scorpion, fighter.player);
            scorpion.teleport(scorpion.initialPosition.copy());
        }
    };
    const nobodyPerforms = () => scene.world.npcList.filter(npc => npc?.exists && isPerforming(npc)).map(npc => npc!.key);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 617, leaveOutNpcSpawns: [] });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 };
        scene.placePlayer({ at: LUMBRIDGE, skills, quests: { [QUEST]: SENT_TO_JAIL }, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({
            at: IN_THE_ARENA,
            skills,
            quests: { [QUEST]: SENT_TO_JAIL },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: RUNE_SCIMITAR },
            inventory: teleportRunes(),
        });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await wait(2);
        expect([OGRE, SCORPION, BOUNCER, GENERAL].map(key => all(key).length)).toEqual([1, 1, 1, 1]);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    // Each test stands by itself, whatever became of the one before: a second creature let out in it and left with nobody to fight
    // would roam the arena and go for the player in the next, as it does in the game
    beforeEach(async () => {
        if (!fighter.online) {
            await fighter.comesBack();
        }
        for (const left of [SCORPION, BOUNCER, OGRE].flatMap(all)) {
            if (!left.respawns && combatStateOf(left).target !== fighter.player) {
                left.despawn();
            }
        }
    });

    it('leaves the scorpion to itself when the player is taken out of the world as it is let out', async () => {
        await isStoppedAtTheDoor();
        for (let tick = 0; tick < 20 && !fighter.player.lock.has('cutscene'); tick++) {
            await wait(1);
        }
        expect(fighter.player.lock.has('cutscene')).toBe(true);
        await wait(2);
        await fighter.isTakenOut();
        await wait(3);
        expect(nobodyPerforms()).toEqual([]);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
        expect([stage(), all(SCORPION).length]).toEqual([SENT_TO_JAIL, 1]);
    }, 300_000);

    it('lets the scorpion be fought again, and left again by a teleport', async () => {
        cageAgain();
        await at(SENT_TO_JAIL);
        await fightAgain(SCORPION);
        await fighter.teleports();
        const { x, y, held, foes } = fighter.stands();
        expect(Math.abs(x - VARROCK.x) + Math.abs(y - VARROCK.y)).toBeLessThan(8);
        expect([held, foes]).toEqual([false, []]);
        expect([stage(), all(SCORPION).length]).toEqual([SENT_TO_JAIL, 1]);
        cageAgain();
        await at(SENT_TO_JAIL);
        await fightAgain(SCORPION);
    }, 300_000);

    it('has a scorpion for each of two players', async () => {
        one().teleport(new Position(IN_THE_ARENA.x - 1, IN_THE_ARENA.y, 0));
        await wait(4);
        const door = async () => {
            for (let tries = 0; tries < 20; tries++) {
                const found = (await bystander.look(12)).entities.find(isArenaDoor);
                const menu = found ? await bystander.menuFor(found.ref).catch(() => null) : null;
                if (found && menu?.menu.some(row => row.option.startsWith('Open'))) {
                    return found.ref;
                }
                await bystander.camera('left', 20);
                await wait(1);
            }
            throw new Error('The door never came within reach.');
        };
        await bystander.click(await door(), 'Open');
        await talkThrough(bystander, time, [], 60);
        for (let tick = 0; tick < 40 && all(SCORPION).length < 2; tick++) {
            await wait(1);
        }
        expect(all(SCORPION)).toHaveLength(2);
        // Room to roam for the second as for the first, or it stands before its shut cage once its player is gone, in the next one's way
        expect(all(SCORPION).map(scorpion => scorpion.movementRadius)).toEqual([5, 5]);
        const [first, second] = all(SCORPION);
        for (const [scorpion, player] of [
            [first, fighter.player],
            [second, one()],
        ] as const) {
            dealDamage(scorpion, { damage: 500, source: player });
        }
        await wait(8);
        one().teleport(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0));
        expect(stage()).toBe(DEFEATED_SCORPION);
        expect(nobodyPerforms()).toEqual([]);
    }, 300_000);

    it('takes a shut window in the General’s talk for no answer: one scorpion again, and Bouncer can still be called', async () => {
        await fighter.shutsTheWindow();
        await fighter.untilGone();
        await fighter.comesBack();
        expect(stage()).toBe(DEFEATED_SCORPION);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
        for (let tick = 0; tick < 150 && all(SCORPION).length === 0; tick++) {
            await wait(1);
        }
        expect(all(SCORPION)).toHaveLength(1);
        await at(DEFEATED_SCORPION);
        await fightAgain(BOUNCER);
    }, 300_000);

    it('goes on with Bouncer for a player who shut the window and logs in again', async () => {
        await fighter.isStruckAt();
        const left = fighter.player;
        await fighter.shutsTheWindow();
        await wait(2);
        expect(fighter.online).toBe(left);
        await fighter.comesBack();
        await wait(2);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false, foes: [BOUNCER] });
        expect(stage()).toBe(DEFEATED_SCORPION);
    }, 300_000);

    it('sends a player Bouncer kills to Lumbridge, and has him again for the next try', async () => {
        await fighter.dies();
        expect(fighter.stands()).toMatchObject({ ...LUMBRIDGE, shared: true, held: false, foes: [] });
        expect([stage(), all(BOUNCER).length]).toEqual([DEFEATED_SCORPION, 1]);
        await at(DEFEATED_SCORPION);
        await fightAgain(BOUNCER);
    }, 300_000);

    it('comes for a player who was taken out of the world in the General’s talk over Bouncer, by way of the Servils', async () => {
        dealDamage(all(BOUNCER)[0], { damage: 500, source: fighter.player });
        for (let tick = 0; tick < 12 && stage() !== DEFEATED_BOUNCER; tick++) {
            await wait(1);
        }
        await wait(2);
        await fighter.isTakenOut();
        await fighter.comesBack();
        expect([stage(), fighter.stands().held]).toEqual([DEFEATED_BOUNCER, false]);
        await at(DEFEATED_BOUNCER);
        await fighter.clicks('Talk-to', seen => seen.type === 'npc' && ['Justin Servil', 'Jeremy Servil'].includes(seen.name ?? ''));
        await talkThrough(fighter.channel, time, [], 200);
        await isFought(GENERAL);
        expect(stage()).toBe(FREED_SERVILS);
    }, 300_000);

    it('has the General come on again for a player who teleported away from him, and counts his death once the window is shut', async () => {
        await fighter.teleports();
        expect(fighter.stands()).toMatchObject({ held: false, foes: [] });
        await at(FREED_SERVILS);
        for (let tries = 0; tries < 5 && !fights(GENERAL); tries++) {
            await fighter.clicks('Talk-to', seen => seen.type === 'npc' && seen.name === 'General Khazard');
            await talkThrough(fighter.channel, time, [], 60);
            await wait(3);
        }
        const general = await isFought(GENERAL);
        await fighter.isStruckAt();
        dealDamage(general, { damage: 500, source: fighter.player });
        await time.advance(1);
        await fighter.shutsTheWindow();
        await fighter.untilGone();
        await fighter.comesBack();
        expect(stage()).toBe(DEFEATED_GENERAL);
    }, 300_000);

    it('leaves the ogre standing over Justin when the player teleports away, and it goes for the next who comes', async () => {
        await at(OGRE_FIGHT);
        await isStoppedAtTheDoor();
        for (let tick = 0; tick < 60 && !(fighter.player.lock.has('cutscene') || fights(OGRE)); tick++) {
            await wait(1);
        }
        for (let tick = 0; tick < 60 && fighter.player.lock.has('cutscene'); tick++) {
            await wait(1);
        }
        await fighter.teleports();
        expect(fighter.stands()).toMatchObject({ held: false, foes: [] });
        expect([stage(), all(OGRE).length, nobodyPerforms()]).toEqual([OGRE_FIGHT, 1, []]);
        await at(OGRE_FIGHT);
        await isStoppedAtTheDoor();
        await isFought(OGRE);
    }, 300_000);
});
