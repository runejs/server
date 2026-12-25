import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { incantationOf } from '@plugins/quests/demon-slayer/set-pieces/api';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * Delrith's fight cut short once it is on: a teleport, a window shut, in the fight, at the incantation and in the vortex, and somebody
 * else on the circle. The summoning left halfway and a death in the fight are demon-slayer-set-pieces.scene's. Whatever happens, no copy
 * of the circle is left behind, the player stands free in the world, and the quest is done or can be done again.
 */
describe('Delrith, cut short', () => {
    const QUEST = 'rs:demon_slayer';
    const HAS_SILVERLIGHT = 29;
    const NORTH_OF_THE_CIRCLE = { x: 3229, y: 3379 };
    const ON_THE_CIRCLE = { x: 3229, y: 3372 };
    const SILVERLIGHT = 2402;
    const VORTEX = 16;

    let scene: Scene;
    let time: Lockstep;
    let bystander: PlayerChannel;
    let fighter: Fighter;

    const inCopies = (): Npc[] =>
        scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && String(npc.instanceId).startsWith('arena:'));
    const delrith = (key = 'rs:delrith') => inCopies().find(npc => npc.key === key);
    const stage = () => {
        const quest = fighter.player.getQuest(QUEST);
        return quest.complete ? 'complete' : quest.progress;
    };
    const wait = async (ticks: number) => {
        for (let tick = 0; tick < ticks; tick++) {
            if (fighter.online) {
                fighter.heal();
            }
            await time.advance(1);
        }
    };
    /** Walks onto the circle, reads whatever is said there, and stands before Delrith. */
    const facesHim = async (): Promise<Npc> => {
        fighter.player.teleport(new Position(NORTH_OF_THE_CIRCLE.x, NORTH_OF_THE_CIRCLE.y, 0));
        await wait(3);
        await fighter.channel.walkTo(ON_THE_CIRCLE.x, ON_THE_CIRCLE.y);
        for (let tries = 0; tries < 12 && !delrith(); tries++) {
            await wait(4);
            await talkThrough(fighter.channel, time, [], 40);
        }
        expect(delrith()).toBeDefined();
        await wait(2);
        return delrith()!;
    };
    /** Brings him to nothing: he stands weakened, and the player wonders what the words were. */
    const weakensHim = async () => {
        for (const wizard of inCopies().filter(npc => npc.key.startsWith('rs:dark_wizard'))) {
            wizard.despawn();
        }
        dealDamage(delrith()!, { damage: 50, source: fighter.player });
        await wait(3);
        expect(delrith('rs:weakened_delrith')).toBeDefined();
    };
    /** Says the words, and waits until he is on his way into the vortex. */
    const banishesHim = async () => {
        await weakensHim();
        const said = await talkThrough(fighter.channel, time, incantationOf(fighter.player), 60);
        expect(said).toContain('Delrith is sucked into the vortex...');
    };
    const nobodyIsLeft = async () => {
        await wait(3);
        expect(inCopies()).toEqual([]);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false, foes: [] });
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 619 });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 };
        scene.placePlayer({ at: LUMBRIDGE });
        scene.placeSecondPlayer({
            at: NORTH_OF_THE_CIRCLE,
            skills,
            quests: { [QUEST]: HAS_SILVERLIGHT },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: SILVERLIGHT },
            inventory: teleportRunes(),
        });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await wait(2);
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

    it('is seen by nobody else on the circle', async () => {
        const his = (await facesHim()).worldIndex;
        scene.world.findPlayer(scene.username)!.teleport(new Position(ON_THE_CIRCLE.x, ON_THE_CIRCLE.y, 0));
        await wait(4);
        const seen = (await bystander.look(12)).entities;
        expect(seen.filter(each => each.type === 'npc' && each.index === his)).toEqual([]);
        expect(seen.filter(each => each.type === 'player' && each.index === fighter.player.worldIndex)).toEqual([]);
    }, 300_000);

    it('is over when they teleport away', async () => {
        await fighter.teleports();
        const { x, y } = fighter.stands();
        expect(Math.abs(x - VARROCK.x) + Math.abs(y - VARROCK.y)).toBeLessThan(8);
        await nobodyIsLeft();
        expect(stage()).toBe(HAS_SILVERLIGHT);
    }, 180_000);

    it('is over for one who shuts the window and logs in again, who can face him again', async () => {
        await facesHim();
        await fighter.shutsTheWindow();
        await fighter.comesBack();
        await nobodyIsLeft();
        expect(stage()).toBe(HAS_SILVERLIGHT);
        await facesHim();
    }, 300_000);

    it('is over for one whose window is shut before the words are said', async () => {
        await weakensHim();
        await fighter.shutsTheWindow();
        await fighter.untilGone();
        await fighter.comesBack();
        await nobodyIsLeft();
        expect(stage()).toBe(HAS_SILVERLIGHT);
    }, 300_000);

    it('goes into the vortex for one who teleports away meanwhile, or can be faced again', async () => {
        await facesHim();
        await banishesHim();
        await fighter.teleports();
        await wait(VORTEX);
        await nobodyIsLeft();
        expect(['complete', HAS_SILVERLIGHT]).toContain(stage());
    }, 300_000);

    it('goes into the vortex for one whose window is shut meanwhile, or can be faced again', async () => {
        if (stage() === 'complete') {
            // Set back by hand: the game itself keeps a completed quest completed
            const quest = fighter.player.getQuest(QUEST);
            quest.complete = false;
            quest.progress = HAS_SILVERLIGHT;
        }
        await facesHim();
        await banishesHim();
        await fighter.shutsTheWindow();
        await wait(VORTEX);
        await fighter.untilGone();
        await fighter.comesBack();
        await nobodyIsLeft();
        expect(['complete', HAS_SILVERLIGHT]).toContain(stage());
    }, 300_000);

    it('is banished at last, once', async () => {
        if (stage() !== 'complete') {
            await facesHim();
            await banishesHim();
            for (let tick = 0; tick < 40 && stage() !== 'complete'; tick++) {
                await wait(1);
            }
        }
        await nobodyIsLeft();
        expect(stage()).toBe('complete');
        expect(fighter.player.getQuestPoints()).toBe(3);
    }, 300_000);
});
