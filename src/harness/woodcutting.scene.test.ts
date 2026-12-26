import { findItem, soundId } from '@engine/config/config-handler';
import { Skills } from '@engine/world/actor/skills';
import * as chance from '@plugins/skills/woodcutting/chance';
import {
    ALL_TREES,
    AXES,
    AXE_ITEM,
    type Axe,
    CHOP_CYCLE_TICKS,
    MACHETE_ITEM,
    TREES,
    type Tree,
    WOODCUTTING_SOUNDS,
    axeFor,
} from '@plugins/skills/woodcutting/woodcutting.constants';
import { filestore } from '@server/game/game-server';
import type { Observation, Until } from './clock';
import { type AnimationView, type Look, PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * Woodcutting as a player meets it, tree by tree and axe by axe: what the client is told, when, and what the
 * server then holds to be true. The Director places the scene; from then on everything goes through the client.
 *
 * Trees the Director spawns cover every type for the log, the experience, the sounds, the animation cadence, the
 * level gate and the stump. Felling and regrowth are also checked against a real map tree, which is how a player
 * actually meets a falling tree.
 */
describe('woodcutting', () => {
    const SEED = 1337;
    const PLAYER_AT = { x: 3222, y: 3218 };
    const TREE_AT = { x: 3222, y: 3220 };
    const TREE = 1276;
    /** From the first swing to the first roll, which swings again (recorded, OSRS cap1540 t62 and t64). */
    const FIRST_ROLL_TICKS = 2;

    const logId = (tag: string): number => findItem(tag)!.gameId;

    /**
     * Which axe each tree is met with, so that every axe is swung somewhere in the matrix, chosen strong enough
     * that a log arrives within a sensible number of swings.
     */
    const AXE_FOR_TREE: Record<string, number> = {
        Tree: AXE_ITEM.bronze,
        // The burnt dead tree, for its charcoal
        'Dead tree': AXE_ITEM.bronze,
        'Achey Tree': AXE_ITEM.iron,
        Oak: AXE_ITEM.black,
        Willow: AXE_ITEM.mithril,
        Teak: AXE_ITEM.steel,
        'Maple tree': AXE_ITEM.rune,
        'Hollow tree': AXE_ITEM.adamant,
        Mahogany: AXE_ITEM.rune,
        Yew: AXE_ITEM.rune,
        'Magic tree': AXE_ITEM.dragon,
    };

    const chopOption = (tree: Tree): string => (tree.name === 'Achey Tree' ? 'Chop' : 'Chop down');
    const firstObject = (tree: Tree): number => [...tree.objects.keys()][0];
    const expForLevel = (level: number): number => new Skills(null as never).getExpForLevel(level);
    const messages = (observations: Observation[]): string[] =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const ofType = (observations: Observation[], type: string): Observation[] => observations.filter(o => o.type === type);
    const atTick = (observations: Observation[], tick: number): Observation[] => observations.filter(o => Number(o.tick) === tick);
    const tickOf = (observation: Observation | undefined): number => Number(observation?.tick);
    const consecutiveDiffs = (ticks: number[]): number[] => ticks.slice(1).map((tick, i) => tick - ticks[i]);

    /**
     * Mahogany's model is tall enough that its pick point projects above the viewport at the default camera pitch,
     * so the camera is raised before chopping it. Every other tree is in view as placed.
     */
    const needsRaisedCamera = (tree: Tree): boolean => tree.name === 'Mahogany';

    /**
     * Enough ticks for a log to be all but certain at these odds, generous over the seed's actual run.
     */
    const logBudget = (tree: Tree, axe: Axe, level: number): number => {
        const perSwing = Math.min(chance.chopChance(tree, axe, level), 256) / 256;
        return Math.ceil(8 / perSwing) * CHOP_CYCLE_TICKS + CHOP_CYCLE_TICKS;
    };

    describe.each(TREES.map(tree => [tree.name, tree] as const))('a %s, met with the axe it calls for', (_, tree) => {
        const axe = axeFor(AXE_FOR_TREE[tree.name])!;
        const stump = tree.objects.get(firstObject(tree));
        const { fallChance } = tree;
        const falls = fallChance === 1;
        let scene: Scene;
        let found: ReturnType<typeof PlayerChannel.find>;
        let click: Awaited<ReturnType<PlayerChannel['click']>>;
        let swing: Until;
        let log: Until;
        let animation: AnimationView;
        let afterwards: Observation[];
        let truth: ReturnType<Scene['truth']>;
        let logsGained: number;
        let logName: string;
        let chopObs: Observation[];
        let firstSwingTick: number;
        let logTick: number;

        beforeAll(async () => {
            // One log in eight fells a tree of many: this one stands, to be watched for a few swings
            (tree as { fallChance: number }).fallChance = falls ? 1 : 0;
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: firstObject(tree), at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: tree.level }, inventory: [axe.itemId] });
            const { player, time } = await scene.begin();
            if (needsRaisedCamera(tree)) {
                await player.camera('up', 45);
            }

            // The tree spawned for the scene, where the map has others of its name nearby (dead trees)
            const seen = await player.look();
            found =
                seen.entities.find(
                    entity =>
                        entity.type === 'object' &&
                        entity.id === firstObject(tree) &&
                        entity.at.x === TREE_AT.x &&
                        entity.at.y === TREE_AT.y,
                ) ?? PlayerChannel.find(seen, tree.name);
            click = await player.click(found!.ref, chopOption(tree));
            swing = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'You swing your axe at the tree.' },
                maxTicks: 6,
            });
            log = await time.until({
                observation: 'inventory.gained',
                where: { id: logId(tree.logs!) },
                maxTicks: logBudget(tree, axe, tree.level),
            });
            animation = await player.animation(axe.animationId);
            afterwards = (await time.advance(CHOP_CYCLE_TICKS * 3)).observations;
            truth = scene.truth();
            chopObs = [...swing.observations, ...log.observations];
            const gained = ofType(log.observations, 'inventory.gained')[0];
            logsGained = 1 + ofType(afterwards, 'inventory.gained').length;
            logName = String(gained?.name).toLowerCase();
            firstSwingTick = tickOf(ofType(swing.observations, 'self.animation').find(o => o.id === axe.animationId));
            logTick = tickOf(gained);
        });

        afterAll(async () => {
            (tree as { fallChance: number }).fallChance = fallChance;
            await scene.destroy();
        });

        it('is named and offers its chop option', () => {
            expect(found?.options).toContain(chopOption(tree));
        });

        it('is clicked through its menu', () => {
            expect(click.clicked.target).toBe(tree.name);
        });

        it('tells the player they are swinging', () => {
            expect(swing.matched).toBe(true);
        });

        it('starts the axe animation with the first swing', () => {
            expect(ofType(swing.observations, 'self.animation').map(o => o.id)).toEqual([axe.animationId]);
        });

        // Two ticks, not one: the op runs the tick after the last step (scenery waits a tick in 2004Scape's engine) and
        // its script queues itself again before the first swing (attempt_cut_tree's p_oploc(1)); live OSRS swings +2
        // after the last step in 77 of 77 recordings
        it('swings two ticks after arriving at the tree', () => {
            const arrival = tickOf(ofType(swing.observations, 'self.moved')[0]);
            expect(firstSwingTick).toBe(arrival + 2);
        });

        it('yields the right logs', () => {
            expect(log.matched).toBe(true);
        });

        it('rolls two ticks after the first swing and every four from there, swinging the axe each time', () => {
            const ticks = ofType(chopObs, 'self.animation')
                .filter(o => o.id === axe.animationId && Number(o.tick) <= logTick)
                .map(o => Number(o.tick));
            expect(ticks[0]).toBe(firstSwingTick);
            expect(consecutiveDiffs(ticks)).toEqual(ticks.slice(1).map((_, i) => (i === 0 ? FIRST_ROLL_TICKS : CHOP_CYCLE_TICKS)));
        });

        it('plays a chop with every swing', () => {
            const ticks = ofType(chopObs, 'message.PlaySound')
                .filter(o => Number(o.soundId) === soundId(WOODCUTTING_SOUNDS.CHOP) && Number(o.tick) <= logTick)
                .map(o => Number(o.tick));
            expect(ticks[0]).toBe(firstSwingTick);
            expect(consecutiveDiffs(ticks)).toEqual(ticks.slice(1).map((_, i) => (i === 0 ? FIRST_ROLL_TICKS : CHOP_CYCLE_TICKS)));
        });

        it("plays Lost City's woodchop1 (3037), which the cache has", () => {
            const sound = Number(ofType(swing.observations, 'message.PlaySound')[0].soundId);
            expect(sound).toBe(3037);
            expect(filestore.soundStore.getSound(sound)).not.toBeNull();
        });

        it('swings an animation the client has', () => {
            expect(animation.exists).toBe(true);
            expect(animation.cycles).toBeGreaterThan(0);
        });

        it('says what it got as the logs show', () => {
            expect(messages(atTick(log.observations, logTick))).toContain(`You get some ${logName}.`);
        });

        it('sends the right experience with the logs', () => {
            const skill = ofType(atTick(log.observations, logTick), 'message.UpdateSkill').find(o => o.skillId === 8);
            expect(skill?.skillExperience).toBe(Math.floor(expForLevel(tree.level) + tree.experience));
        });

        if (falls) {
            it('hides the tree as it falls', () => {
                expect(ofType(atTick(log.observations, logTick), 'message.RemoveObject').length).toBe(1);
            });

            it('leaves its stump where it stood', () => {
                expect(ofType(atTick(log.observations, logTick), 'message.CreateObject').map(o => o.id)).toEqual([stump]);
            });

            it('plays the fall as it falls', () => {
                // tree_fall (2734): Lost City's, and recorded as a tree falls in OSRS
                expect(ofType(atTick(log.observations, logTick), 'message.PlaySound').map(o => Number(o.soundId))).toContain(2734);
            });

            it('stops the animation as it falls', () => {
                expect(ofType(atTick(log.observations, logTick), 'self.animation').map(o => o.id)).toEqual([-1]);
            });

            it('gives nothing more once fallen', () => {
                expect(logsGained).toBe(1);
            });
        } else {
            it('keeps standing after a log', () => {
                expect(ofType(log.observations, 'message.RemoveObject')).toEqual([]);
            });

            it('swings straight into the next chop', () => {
                expect(ofType(atTick(log.observations, logTick), 'self.animation').map(o => o.id)).toEqual([axe.animationId]);
            });

            it('keeps being chopped', () => {
                expect(ofType(afterwards, 'self.animation').filter(o => o.id === axe.animationId).length).toBe(3);
            });
        }

        it('really gave the logs it showed', () => {
            expect(truth.player.inventory.filter(item => item.itemId === logId(tree.logs!)).length).toBe(logsGained);
        });

        it('really gave the experience for them', () => {
            expect(truth.player.skills.woodcutting.exp).toBeCloseTo(expForLevel(tree.level) + logsGained * tree.experience, 5);
        });
    });

    describe('the axe swing', () => {
        let scene: Scene;
        let animation: AnimationView;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: PLAYER_AT });
            const { player } = await scene.begin();
            animation = await player.animation(axeFor(AXE_ITEM.bronze)!.animationId);
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is shorter than the four-tick cycle, so the player idles between swings', () => {
            expect(animation.ticks).toBeGreaterThan(1);
            expect(animation.ticks).toBeLessThan(CHOP_CYCLE_TICKS);
        });
    });

    describe('every axe animation', () => {
        let scene: Scene;
        let animations: AnimationView[];

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: PLAYER_AT });
            const { player } = await scene.begin();
            animations = await Promise.all(AXES.map(axe => player.animation(axe.animationId)));
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('exists in the client cache', () => {
            expect(animations.map(animation => animation.exists)).toEqual(AXES.map(() => true));
        });
    });

    describe.each(TREES.filter(tree => tree.level > 1).map(tree => [tree.name, tree] as const))('a %s, one level short', (_, tree) => {
        let scene: Scene;
        let refusal: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: firstObject(tree), at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: tree.level - 1 }, inventory: [AXE_ITEM.bronze] });
            const { player, time } = await scene.begin();
            if (needsRaisedCamera(tree)) {
                await player.camera('up', 45);
            }
            const found = PlayerChannel.find(await player.look(), tree.name);
            await player.click(found!.ref, chopOption(tree));
            refusal = await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('names the level it takes', () => {
            expect(messages(refusal.observations)).toEqual([`You need a Woodcutting level of ${tree.level} to chop down this tree.`]);
        });

        it('never swings', () => {
            expect(ofType(refusal.observations, 'self.animation')).toEqual([]);
        });
    });

    /**
     * Felling and regrowth against a real map tree, a cache object rather than one the Director spawned, which is
     * how a player actually meets a falling tree. Two normal trees and an oak stand here in the goblin field east
     * of Lumbridge.
     */
    describe('a real tree, felled and regrown', () => {
        const STAND = { x: 3264, y: 3224 };
        const TREE_REF = 'object:1276@3264,3225';
        const STUMP = 1342;
        const normal = TREES.find(candidate => candidate.name === 'Tree')!;
        let scene: Scene;
        let felled: Until;
        let regrown: Until;
        let seen: Look;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: STAND, skills: { woodcutting: 40 }, inventory: [AXE_ITEM.bronze] });
            const { player, time } = await scene.begin();
            await player.click(TREE_REF, 'Chop down');
            felled = await time.until({ observation: 'message.CreateObject', where: { id: STUMP }, maxTicks: 40 });
            regrown = await time.until({ observation: 'message.CreateObject', where: { id: TREE }, maxTicks: normal.respawn.high + 2 });
            seen = await player.look(4);
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('leaves a stump when it falls', () => {
            expect(felled.matched).toBe(true);
        });

        it('regrows within its respawn window', () => {
            expect(regrown.matched).toBe(true);
            expect(regrown.ticksElapsed).toBeGreaterThanOrEqual(normal.respawn.low);
            expect(regrown.ticksElapsed).toBeLessThanOrEqual(normal.respawn.high + 1);
        });

        it('can be chopped again once regrown', () => {
            expect(PlayerChannel.find(seen, 'Tree', 'Chop down')).not.toBeNull();
        });
    });

    describe('reaching a new level', () => {
        const oak = TREES.find(candidate => candidate.name === 'Oak')!;
        const OAK_REF = 'object:1281@3260,3223';
        const STAND = { x: 3260, y: 3222 };
        const LEVEL = 15;
        const { fallChance } = oak;
        let scene: Scene;
        /** Up to the level, and for more than a turn under its box. */
        let levelUp: Observation[] = [];
        /** From the tick in which the box is read on. */
        let afterwards: Observation[] = [];
        let read: number;
        let truth: ReturnType<Scene['truth']>;

        const swings = (observations: Observation[]): number[] =>
            ofType(observations, 'self.animation')
                .filter(({ id }) => id === axeFor(AXE_ITEM.black)!.animationId)
                .map(tickOf);

        beforeAll(async () => {
            // It would fall to one log in eight, and maybe to the very one that brings the level
            (oak as { fallChance: number }).fallChance = 0;
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: STAND, skills: { woodcutting: LEVEL }, inventory: [AXE_ITEM.black] });
            const { player, time } = await scene.begin();
            await player.click(OAK_REF, 'Chop down');
            const { observations } = await time.until({
                observation: 'message.UpdateSkill',
                where: { skillId: 8, skillLevel: LEVEL + 1 },
                maxTicks: 1200,
            });
            // Long enough for the swing that would have followed, had it not waited under the box
            levelUp = [...observations, ...(await time.advance(CHOP_CYCLE_TICKS + 2)).observations];
            truth = scene.truth();
            const { widgets } = await player.interfaces();
            const box = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])];
            await player.click(box.find(({ visible, text }) => visible && text === 'Click here to continue')!.ref);
            const reads = await time.advance(1);
            read = reads.tick;
            afterwards = [...reads.observations, ...(await time.advance(3 * CHOP_CYCLE_TICKS)).observations];
        }, 300_000);

        afterAll(async () => {
            (oak as { fallChance: number }).fallChance = fallChance;
            await scene.destroy();
        });

        it('announces the level in the chatbox the tick after the experience', () => {
            const skillTick = tickOf(ofType(levelUp, 'message.UpdateSkill').find(o => o.skillLevel === LEVEL + 1));
            const congratulations = levelUp.find(
                o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'Congratulations, you just advanced a woodcutting level.',
            );
            expect(tickOf(congratulations)).toBe(skillTick + 1);
        });

        it('opens the level-up dialogue', () => {
            expect(ofType(levelUp, 'message.SetWidgetText').map(o => o.text)).toContain(`Your woodcutting level is now ${LEVEL + 1}.`);
            expect(ofType(levelUp, 'message.ShowPermanentChatboxWidget').map(o => o.widgetId)).toContain(177);
        });

        it('sets off the fireworks', () => {
            expect(ofType(levelUp, 'self.graphic').map(o => o.id)).toContain(199);
        });

        it('has the axe wait under the box', () => {
            const box = tickOf(ofType(levelUp, 'message.ShowPermanentChatboxWidget').find(o => o.widgetId === 177));
            expect(swings(levelUp).length).toBeGreaterThan(0);
            expect(swings(levelUp).filter(tick => tick > box)).toEqual([]);
        });

        it('goes on by itself once the box is read, a full turn later and with no word of a new swing', () => {
            const [first, second] = swings(afterwards);
            // The click is played in the tick it is read in, or the one after
            expect([CHOP_CYCLE_TICKS - 1, CHOP_CYCLE_TICKS]).toContain(first - read);
            expect(second - first).toBe(CHOP_CYCLE_TICKS);
            expect(messages(afterwards)).not.toContain('You swing your axe at the tree.');
        });

        it('really is the new level', () => {
            expect(truth.player.skills.woodcutting.level).toBe(LEVEL + 1);
        });
    });

    describe('with a rune axe wielded and a bronze axe carried', () => {
        let scene: Scene;
        let swing: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({
                at: PLAYER_AT,
                skills: { woodcutting: 41 },
                inventory: [AXE_ITEM.bronze],
                equipment: { main_hand: AXE_ITEM.rune },
            });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Tree');
            await player.click(found!.ref, 'Chop down');
            swing = await time.until({ observation: 'self.animation', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('swings the rune axe', () => {
            expect(ofType(swing.observations, 'self.animation').map(o => o.id)).toEqual([axeFor(AXE_ITEM.rune)!.animationId]);
        });
    });

    describe('with a rune axe carried but not the level for it', () => {
        let scene: Scene;
        let swing: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: 20 }, inventory: [AXE_ITEM.rune, AXE_ITEM.bronze] });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Tree');
            await player.click(found!.ref, 'Chop down');
            swing = await time.until({ observation: 'self.animation', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('swings the bronze axe instead', () => {
            expect(ofType(swing.observations, 'self.animation').map(o => o.id)).toEqual([axeFor(AXE_ITEM.bronze)!.animationId]);
        });
    });

    describe('with a full inventory', () => {
        let scene: Scene;
        let refusal: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({
                at: PLAYER_AT,
                skills: { woodcutting: 40 },
                inventory: [AXE_ITEM.bronze, ...new Array(27).fill(logId('rs:logs'))],
            });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Tree');
            await player.click(found!.ref, 'Chop down');
            refusal = await time.until({ observation: 'message.PlaySound', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is told the inventory is full, in terms of the logs, with the sound of a wrong answer (OSRS 1723 t201)', () => {
            expect(messages(refusal.observations)).toEqual(['Your inventory is too full to hold any more logs.']);
            expect(ofType(refusal.observations, 'message.PlaySound').map(({ soundId }) => soundId)).toEqual([2277]);
        });

        it('never swings', () => {
            expect(ofType(refusal.observations, 'self.animation')).toEqual([]);
        });
    });

    describe('filling the last inventory slot', () => {
        const willow = TREES.find(candidate => candidate.name === 'Willow')!;
        let scene: Scene;
        let log: Until;
        let after: Observation[];
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: firstObject(willow), at: TREE_AT });
            scene.placePlayer({
                at: PLAYER_AT,
                skills: { woodcutting: 60 },
                inventory: [AXE_ITEM.rune, ...new Array(26).fill(logId('rs:logs'))],
            });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Willow');
            await player.click(found!.ref, 'Chop down');
            log = await time.until({ observation: 'inventory.gained', where: { id: logId('rs:willow_logs') }, maxTicks: 120 });
            after = (await time.advance(CHOP_CYCLE_TICKS * 2)).observations;
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('gets the one log that fits', () => {
            expect(log.matched).toBe(true);
        });

        it('fills the inventory exactly, gaining nothing more', () => {
            expect(truth.player.inventory.length).toBe(28);
            expect(ofType(after, 'inventory.gained')).toEqual([]);
        });

        it('stops swinging once there is no room', () => {
            expect(ofType(after, 'self.animation').map(o => o.id)).not.toContain(axeFor(AXE_ITEM.rune)!.animationId);
        });
    });

    describe('chopping a tree the player already stands at', () => {
        let scene: Scene;
        let readOnTick: number;
        let swing: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: { x: TREE_AT.x, y: TREE_AT.y - 1 }, skills: { woodcutting: 40 }, inventory: [AXE_ITEM.bronze] });
            const { player, time } = await scene.begin();
            await time.advance(2);
            await player.click(PlayerChannel.find(await player.look(), 'Tree')!.ref, 'Chop down');
            // The server reads a click sent between ticks two ticks later, as the first step of a walk clicked the same way
            // shows
            readOnTick = time.tick + 2;
            swing = await time.until({ observation: 'self.animation', where: { id: axeFor(AXE_ITEM.bronze)!.animationId }, maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        // With no walk the op runs the tick the click is read, and attempt_cut_tree's p_oploc(1) puts the swing a tick
        // later
        it('swings the tick after the server reads the click', () => {
            expect(swing.matched).toBe(true);
            expect(tickOf(ofType(swing.observations, 'self.animation')[0])).toBe(readOnTick + 1);
        });

        it('never moves', () => {
            expect(ofType(swing.observations, 'self.moved')).toEqual([]);
        });
    });

    describe('walking away a tick into the chop', () => {
        const AWAY = { x: 3222, y: 3215 };
        let scene: Scene;
        let roll: jest.SpyInstance;
        let observations: Observation[] = [];
        let truth: ReturnType<Scene['truth']>;
        let seen: Look;

        beforeAll(async () => {
            // The first roll comes two ticks after the swing, no later than the click to walk is read: it yields nothing here
            roll = jest.spyOn(chance, 'rollChop').mockReturnValue(false);
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: 40 }, inventory: [AXE_ITEM.bronze] });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Tree');
            await player.click(found!.ref, 'Chop down');
            // Once the axe is swinging: the first swing is two ticks after the player reaches the tree
            const swing = await time.until({
                observation: 'self.animation',
                where: { id: axeFor(AXE_ITEM.bronze)!.animationId },
                maxTicks: 6,
            });
            expect(swing.matched).toBe(true);
            await time.advance(1);
            // By the client's pathfinder, as a click would: with the camera settled behind the player the tile is
            // below the viewport's edge
            await player.walkTo(AWAY.x, AWAY.y);
            observations = (await time.advance(10)).observations;
            seen = await player.look();
            truth = scene.truth();
        });

        afterAll(async () => {
            roll.mockRestore();
            await scene.destroy();
        });

        it('ends up on the tile it walked to', () => {
            expect(seen.self.position).toEqual(AWAY);
        });

        it('stops the animation', () => {
            expect(ofType(observations, 'self.animation').map(o => o.id)).toContain(-1);
        });

        it('never sees logs arrive', () => {
            expect(ofType(observations, 'inventory.gained')).toEqual([]);
        });

        it('really has no logs', () => {
            expect(truth.player.inventory.map(item => item.itemId)).toEqual([AXE_ITEM.bronze]);
        });
    });

    describe('without an axe', () => {
        let scene: Scene;
        let refusal: Error | null = null;
        let chat: string[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Tree');
            try {
                await player.click(found!.ref, 'Chop');
            } catch (error) {
                refusal = error as Error;
            }
            await player.click(found!.ref, 'Chop down');
            chat = messages((await time.advance(3)).observations);
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('refuses an option the menu does not offer, naming what it did offer', () => {
            expect(refusal?.message).toContain('"Chop" not offered');
        });

        it('is told by the game that it has no axe, in both lines', () => {
            expect(chat).toContain('You need an axe to chop down this tree.');
            expect(chat).toContain('You do not have an axe which you have the woodcutting level to use.');
        });
    });

    /**
     * Karamja jungle is cut with a machete, not an axe: it gives Woodcutting experience and nothing to carry,
     * offers "Chop-down", and leaves the jungle stump.
     */
    describe('jungle, cut with a machete', () => {
        const jungle = ALL_TREES.find(candidate => candidate.name === 'Jungle Tree')!;
        const JUNGLE_TREE = 4818;
        const JUNGLE_STUMP = jungle.objects.get(JUNGLE_TREE);
        let scene: Scene;
        let found: ReturnType<typeof PlayerChannel.find>;
        let swing: Until;
        let cut: Until;
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: JUNGLE_TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: jungle.level }, inventory: [MACHETE_ITEM] });
            const { player, time } = await scene.begin();
            found = PlayerChannel.find(await player.look(), 'Jungle Tree');
            await player.click(found!.ref, 'Chop-down');
            swing = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'You swing your machete at the jungle.' },
                maxTicks: 6,
            });
            cut = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'You cut through the jungle.' },
                maxTicks: 120,
            });
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('offers Chop-down', () => {
            expect(found?.options).toContain('Chop-down');
        });

        it('is swung at with the machete', () => {
            expect(swing.matched).toBe(true);
        });

        it('gives experience and nothing to carry', () => {
            expect(cut.matched).toBe(true);
            expect(ofType(cut.observations, 'inventory.gained')).toEqual([]);
            expect(truth.player.skills.woodcutting.exp).toBeCloseTo(expForLevel(jungle.level) + jungle.experience, 5);
            expect(truth.player.inventory.map(item => item.itemId)).toEqual([MACHETE_ITEM]);
        });

        it('leaves the jungle stump', () => {
            const tick = tickOf(
                cut.observations.find(o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'You cut through the jungle.'),
            );
            expect(ofType(atTick(cut.observations, tick), 'message.CreateObject').map(o => o.id)).toEqual([JUNGLE_STUMP]);
        });
    });

    describe('jungle without a machete', () => {
        let scene: Scene;
        let refusal: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: 4818, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: 10 }, inventory: [AXE_ITEM.rune] });
            const { player, time } = await scene.begin();
            const found = PlayerChannel.find(await player.look(), 'Jungle Tree');
            await player.click(found!.ref, 'Chop-down');
            refusal = await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is refused even with a fine axe in hand', () => {
            expect(messages(refusal.observations)).toEqual(['You need a machete to cut through the jungle.']);
            expect(ofType(refusal.observations, 'self.animation')).toEqual([]);
        });
    });

    describe('the tree-fall sound', () => {
        it('is tree_fall, which the cache has', () => {
            expect(soundId(WOODCUTTING_SOUNDS.TREE_FALLS)).toBe(2734);
            expect(filestore.soundStore.getSound(2734)).not.toBeNull();
        });
    });
});
