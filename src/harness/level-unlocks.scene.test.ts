import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { SkillName } from '@engine/world/actor/skills';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

const INVENTORY = 3;

/**
 * What a level opens, told in a box after the level-up's own (Lost City 377's levelup_unlocks): after a level won by a click,
 * after several at once, and when something else is in the way.
 */
describe('what a level opens', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const raise = (skill: SkillName, level: number) =>
        self().skills.addExp(skill, self().skills.getExpForLevel(level) - self().skills.get(skill).exp);
    /** Everything the chat area shows now. */
    const shown = async (): Promise<string> => {
        const { widgets } = await player.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text)
            .join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 146 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [gameId('rs:bones')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes after a level won by a click', async () => {
        const { prayer } = self().skills;
        self().skills.setExp('prayer', self().skills.getExpForLevel(4) - 2);
        self().skills.setLevel('prayer', 3);
        await player.openTab(INVENTORY);
        await time.advance(1);
        await player.click('item:0', 'Bury');
        const said = await talkThrough(player, time);
        expect(prayer.levelForExp).toBe(4);
        expect(said).toContain('Your prayer level is now 4.');
        expect(said).toContain('You can now use the Prayer Burst of Strength!');
    });

    it('is the last level’s, after several at once in one skill', async () => {
        raise('attack', 20);
        const said = await talkThrough(player, time);
        expect(said).toContain('Your attack level is now 20.');
        expect(said).toContain('You can now wield Mithril Weaponry!');
        expect(said).not.toContain('Black Weaponry');
    });

    it('is read before the next skill’s level-up comes', async () => {
        raise('defence', 5);
        raise('mining', 15);
        await time.advance(4);
        expect(await shown()).toContain('Your defence level is now 5.');
        await time.advance(6);
        expect(await shown()).not.toContain('mining');
        const said = await talkThrough(player, time);
        const order = [
            'Your defence level is now 5.',
            'You can now wear Steel Armour!',
            'Your mining level is now 15.',
            'You can now mine Iron.',
        ].map(line => said.indexOf(line));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(order[0]).toBeGreaterThanOrEqual(0);
    });

    it('waits, as its level-up does, for a conversation to end', async () => {
        void dialogue([self()], [text => 'Something is being said.']);
        await time.advance(1);
        raise('woodcutting', 15);
        await time.advance(5);
        expect(await shown()).toContain('Something is being said.');
        expect(await shown()).not.toContain('woodcutting');
        const said = await talkThrough(player, time);
        expect(said).toContain('Your woodcutting level is now 15.');
        expect(said).toContain('You can now cut down Oak Trees.');
    });

    it('shows two pictures where a level opens two things, and nothing where it opens none', async () => {
        raise('crafting', 7);
        expect(await talkThrough(player, time)).toContain('You can now craft Boots and Pie Dishes.');
        raise('strength', 5);
        const said = await talkThrough(player, time);
        expect(said).toContain('Your strength level is now 5.');
        expect(said).not.toContain('You can now');
    });

    it('has the Ancient Magicks for those on them, and nothing at that level for others', async () => {
        raise('magic', 51);
        await talkThrough(player, time);
        raise('magic', 52);
        const said = await talkThrough(player, time);
        expect(said).toContain('Your magic level is now 52.');
        expect(said).not.toContain('Shadow Rush');
        setSpellbook(self(), 'ancient');
        raise('magic', 94);
        expect(await talkThrough(player, time)).toContain('Members can now cast Ice Barrage!');
    });

    it('tells a master of a skill where the cape is sold, in two boxes when four lines are too few', async () => {
        raise('fletching', 99);
        const said = await talkThrough(player, time);
        const order = [
            'Your fletching level is now 99.',
            'Congratulations! You are now a master of Fletching.',
            'Why not visit Hickton, who runs the bow and arrow',
            'special that is only available to true masters of the',
            'Fletching skill!',
        ].map(line => said.indexOf(line));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(order[0]).toBeGreaterThanOrEqual(0);
    });

    it('first tells a master what the level opens, and says nothing of mastery at 98', async () => {
        raise('smithing', 98);
        expect(await talkThrough(player, time)).not.toContain('master');
        raise('smithing', 99);
        const said = await talkThrough(player, time);
        expect(said.indexOf('Rune Two Handed Swords')).toBeGreaterThan(said.indexOf('Your smithing level is now 99.'));
        expect(said.indexOf('You are now a master smith.')).toBeGreaterThan(said.indexOf('Rune Two Handed Swords'));
    });

    it('does not come to a player who walks off from the level-up', async () => {
        raise('firemaking', 15);
        await time.advance(3);
        expect(await shown()).toContain('Your firemaking level is now 15.');
        await player.walkTo(3223, 3219);
        await time.advance(4);
        expect(await shown()).toBe('');
    });
});
