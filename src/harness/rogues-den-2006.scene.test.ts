import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * The Rogues' Den and its maze as Jagex's Knowledge Base has them (article 1985, as archived on 2 November 2006), with two films
 * (3gz1D3Zgywc, 1 September 2006; -HJRUMNkQnk, 22 May 2007): what the place's own scenes do not show. The world's own people and
 * things, and a player with 50 in both skills, who goes in by Brian's leave.
 */
describe("the Rogues' Den, as it was", () => {
    const BRIAN = "Brian O'Richard";
    const [DOORWAY, BARS, HOLDS, LOG, LOCK, SAFE, SPIKES] = [7256, 7251, 7240, 7239, 7246, 7237, 7227];
    const LOBBY = { x: 3056, y: 4990, level: 1 };
    const WAY_IN = { x: 3056, y: 4992, level: 1 };
    const WEAPON_SLOT = 3;
    /** Longer than a level takes to come back anywhere else. */
    const A_LONG_WHILE = 210;

    let scene: Scene;
    let player: PlayerChannel;
    let walker: Walker;
    const levels = () => [walker.me.skills.getLevel('agility'), walker.me.skills.getLevel('thieving')];
    const train = (skill: SkillName, level: number) => {
        walker.me.skills[skill].exp = walker.me.skills.getExpForLevel(level);
        walker.me.skills.setLevel(skill, level);
    };
    const walks = async (x: number, y: number) => {
        await player.walkTo(x, y);
        await walker.outcome([], 2);
    };
    const enters = async () => {
        await walker.go(3056, 4989, 1);
        const said = await walker.use(DOORWAY, 'Open');
        return said.join(' ');
    };
    /** Further on in the maze, in the run they are on. */
    const furtherOn = async (x: number, y: number) => {
        walker.me.teleport(new Position(x, y, 1));
        await walker.step(3);
    };
    const again = async () => {
        // He keeps to the hall's south, with a wall between him and the way in
        await walker.go(3049, 4980, 2);
        const said = await walker.talk(BRIAN, ['I want to try the maze again!']);
        await enters();
        expect(walker.at).toEqual(WAY_IN);
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1985, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2908, y: 3538 },
            skills: { thieving: 50, agility: 49, hitpoints: 60 },
            inventory: [{ itemId: gameId('rs:coins'), amount: 500 }],
        });
        const begun = await scene.begin();
        player = begun.player;
        walker = new Walker(scene, player, begun.time);
        await walker.step(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2 and 3: has its three people, and stethoscopes in the lost and found', async () => {
        await walker.use('Trapdoor', 'Enter');
        await walker.go(3047, 4974, 1);
        for (const name of [BRIAN, 'Martin Thwait', 'Emerald Benedict']) {
            expect([name, !!(await walker.seen(name, 'npc'))]).toEqual([name, true]);
        }
        train('agility', 50);
        await walker.buy('Martin Thwait', 'rs:stethoscope');
        expect(walker.count('rs:stethoscope')).toBe(1);
        train('agility', 49);
    }, 240_000);

    it('4: wants 50 in Agility and in Thieving of whoever asks for the maze', async () => {
        const ask = async () => (await walker.talk(BRIAN, ["Yes actually, what've you got?"])).join(' ');
        expect(await ask()).toContain('Train up your Agility skill to at least 50');
        train('agility', 50);
        train('thieving', 49);
        expect(await ask()).toContain('Train up your Thieving skill to at least 50');
        train('thieving', 50);
        expect(walker.count('rs:mystic_jewel')).toBe(0);
        await walker.talk(BRIAN, ["Yes actually, what've you got?", 'Ok that sounds good!']);
        expect(walker.count('rs:mystic_jewel')).toBe(1);
    }, 240_000);

    it('6: lets nobody in with anything besides the jewel, in the pack or worn', async () => {
        expect(await enters()).toContain("you're not allowed to take anything except that jewel in with you");
        walker.me.inventory.clear();
        walker.me.giveItem('rs:mystic_jewel');
        walker.me.equipment.set(WEAPON_SLOT, { itemId: gameId('rs:bronze_sword'), amount: 1 });
        walker.me.equipmentChanged();
        await walker.step();
        expect(await enters()).toContain("you're not allowed to take anything except that jewel in with you");
        expect(walker.at.y).toBeLessThan(WAY_IN.y);
        walker.me.equipment.clear();
        walker.me.equipmentChanged();
        await walker.step();
        await enters();
        expect(walker.at).toEqual(WAY_IN);
    }, 240_000);

    it('7: has help in the jewel for one who is in there', async () => {
        await walker.item('rs:mystic_jewel', 'Activate');
        const said = await walker.outcome(["No I'm fine thanks."]);
        expect(said.join(' ')).toContain('Want to come out then?');
        expect(walker.at).toEqual(WAY_IN);
    }, 120_000);

    it('8, 9 and 10: takes five levels for the bars and one for a trap, and gives none back', async () => {
        await walks(3056, 4993);
        await walks(3055, 4993);
        // They stay off for a short while alone
        await walker.use(SPIKES, 'Search', { near: { x: 3055, y: 4994 }, quiet: 2 });
        expect(walker.chat).toContain('You temporarily disarm the trap!');
        expect(levels()).toEqual([50, 49]);
        await walks(3055, 4997);
        await walks(3050, 4997);
        await walker.use(BARS, 'Enter', { near: { x: 3049, y: 4997 } });
        expect(walker.at).toEqual({ x: 3048, y: 4997, level: 1 });
        expect(levels()).toEqual([45, 49]);
        await walker.step(A_LONG_WHILE);
        expect(levels()).toEqual([45, 49]);
    }, 400_000);

    it('8: takes four for the log and four for the short ledge', async () => {
        await furtherOn(2958, 5030);
        await walker.use(LOG, 'Climb', { near: { x: 2958, y: 5031 } });
        expect([walker.at, levels()]).toEqual([{ x: 2958, y: 5035, level: 1 }, [41, 49]]);
        await furtherOn(2994, 5004);
        await walker.use(HOLDS, 'Climb', { near: { x: 2993, y: 5004 } });
        expect([walker.at, levels()]).toEqual([{ x: 2988, y: 5004, level: 1 }, [37, 49]]);
    }, 240_000);

    it('11 and 5: puts whoever steps on a trap out unharmed, and Brian lets them try again', async () => {
        await furtherOn(3055, 4993);
        await player.walkTo(3055, 4994);
        expect((await walker.outcome()).join(' ')).toContain("Oh dear, you really didn't get very far did you?");
        expect(walker.chat).toContain('You triggered a floor trap!');
        expect([walker.at, walker.me.skills.getLevel('hitpoints'), walker.count('rs:mystic_jewel')]).toEqual([LOBBY, 60, 0]);
        const said = (await again()).join(' ');
        for (const line of [
            'Hi again, what can I do for you?',
            'I want to try the maze again!',
            "Certainly, here's another jewel, good luck!",
        ]) {
            expect(said).toContain(line);
        }
    }, 240_000);

    it('13: puts out whoever has too little left for the bars', async () => {
        walker.me.skills.setLevel('agility', 4);
        await furtherOn(3050, 4997);
        await walker.use(BARS, 'Enter', { near: { x: 3049, y: 4997 } });
        expect(walker.at).toEqual(LOBBY);
        expect(levels()).toEqual([50, 50]);
    }, 240_000);

    it('17: has flash powder lying near the guards', async () => {
        await again();
        await furtherOn(3009, 5063);
        expect(await walker.seen(/guard/i, 'npc')).toBeDefined();
        await walker.take('rs:flash_powder');
        expect(walker.count('rs:flash_powder')).toBe(5);
    }, 240_000);

    it('14 and 19: takes ten for a lock, of a thief of 80, and pays them at a safe that is trapped', async () => {
        train('thieving', 80);
        await furtherOn(2967, 5061);
        await walker.use(LOCK, 'Pick-lock', { near: { x: 2967, y: 5061 } });
        expect([walker.at, levels()]).toEqual([{ x: 2968, y: 5061, level: 1 }, [50, 70]]);
        await furtherOn(3019, 5047);
        const before = walker.me.skills.thieving.exp;
        // 90 of 200 is over the 70 left, and the lower half of two is the trap; everybody else about rolls with the same dice
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.45);
        const said = await walker.use(SAFE, 'Crack', { near: { x: 3018, y: 5047 } });
        dice.mockRestore();
        expect(walker.chat).toContain('You slip and trigger a trap!');
        expect(said.join(' ')).toContain('120 Thieving Experience.');
        expect(walker.me.skills.thieving.exp - before).toBe(120);
        expect([walker.at, walker.me.inventory.items.filter(Boolean)]).toEqual([LOBBY, []]);
    }, 240_000);

    it("20: pays in a rogue's outfit, not to be traded, or a kit, which stacks", () => {
        const defences = { rogue_mask: 5, rogue_top: 10, rogue_trousers: 7, rogue_gloves: 2, rogue_boots: 2 };
        for (const [piece, bonus] of Object.entries(defences)) {
            const { tradable, equipmentData } = findItem(`rs:${piece}`)!;
            expect([piece, tradable, Object.values(equipmentData!.defensiveBonuses!)]).toEqual([piece, false, Array(5).fill(bonus)]);
        }
        expect(findItem('rs:rogue_kit')!.stackable).toBe(true);
    });
});
