import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { holdsBall } from '@plugins/minigames/gnomeball/pitch';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Walker } from './util/walker/walker';

/**
 * Gnomeball as Jagex's Knowledge Base (article 1981, archived 2 November 2006) and a film of 6 June 2006 (1ITDFFB7aiI) have it, on the pitch as
 * it is, with all its gnomes and with somebody else to pass to. The goals, the tackles and the ball that is won are in gnomeball.scene.
 */
describe('gnomeball, as it was', () => {
    const REF = 'Gnome ball referee';
    const SHOUTS = /wuss|One-Two|get moving|Run faster|Pass now|others to pass to/;
    const SWORDFISH = 6;
    const KEPT = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;

    const other = () => scene.world.findPlayer(scene.secondUsername)!;
    const passToTheOther = async (): Promise<void> => {
        const { ref } = (await player.look(16)).entities.find(({ type }) => type === 'player')!;
        await clickInView(player, time, ref, 'Pass');
        await walker.step(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 47, leaveOutNpcSpawns: [] });
        // The best there are, whom few gnomes tackle: the talks and passes here are not to be broken in upon
        const skills = { agility: 99, ranged: 99, hitpoints: 99, defence: 99 };
        scene.placePlayer({
            at: { x: 2378, y: 3488 },
            skills,
            inventory: Array(SWORDFISH).fill(gameId('rs:swordfish')),
            settings: { autoRetaliateEnabled: false },
        });
        scene.placeSecondPlayer({ at: { x: 2380, y: 3489 }, skills, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is gone into from the west, and has its own options for either team and the goal', async () => {
        await walker.go(2385, 3488);
        await walker.step(2);
        const winger = (await walker.seen('Gnome winger', 'npc'))!;
        expect(winger.options).toContain('Pass-to');
        expect((await walker.seen('Gnome baller', 'npc'))!.options).toContain('Tackle');
        expect((await walker.seen(/goal/i, 'object'))!.options).toContain('Shoot');
        await clickInView(player, time, winger.ref, 'Pass-to');
        await walker.outcome();
        expect(walker.chat).toContain('You need a ball in your hand to throw.');
    }, 180_000);

    it('has the referee tell the rules, and throw a new ball for one that is passed on', async () => {
        const rules = await walker.talk(REF, ["Okay then, I'll have a go."]);
        expect(rules.join(' ')).toContain('Great stuff! There are few rules to Gnomeball');
        await walker.step(4);
        expect(holdsBall(walker.me)).toBe(true);
        // Somebody else on the pitch, by the gate
        other().teleport(new Position(2385, 3490, 0));
        await walker.step(2);
        await passToTheOther();
        expect(walker.chat).toContain('You throw the ball in play.');
        expect([holdsBall(walker.me), holdsBall(other())]).toEqual([false, true]);
        expect(await walker.talk(REF)).toEqual(['Gnome ball referee Have a new ball!']);
        await walker.step(4);
        expect(walker.chat.slice(-2)).toEqual(['The ref throws the ball into the air.', 'You jump up and catch it.']);
        await passToTheOther();
        expect(walker.chat).toContain('They already have a ball in play.');
    }, 240_000);

    it("has a coach at the field's edge, who shouts, and answers questions", async () => {
        await walker.go(2405, 3498, 3);
        let shouted = '';
        for (let tick = 0; tick < 45 && !shouted; tick++) {
            await walker.step();
            shouted = (await walker.seen(/coach/i, 'npc'))?.chat ?? '';
        }
        expect(shouted).toMatch(SHOUTS);
        const said = await walker.talk(/coach/i, ['Does the game bring fame?', 'Yawn']);
        expect(said.join(' ')).toContain("never heard of Speedy Sam The Striker or Norda 'Steal Arms' van Druman?");
        expect(said.join(' ')).toContain(
            "What's the History of Gnome ball? | Are there any special tactics? | Does the game bring fame? | Yawn",
        );
    }, 240_000);

    it('is dangerous: whoever dies on the pitch loses their things', async () => {
        await walker.go(2385, 3488);
        dealDamage(walker.me, { damage: walker.me.skills.hitpoints.level });
        await walker.step(10);
        expect(walker.at.x).toBeGreaterThan(3000);
        expect(walker.count('rs:swordfish')).toBe(KEPT);
    }, 240_000);
});
