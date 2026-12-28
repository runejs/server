import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { canAttackPlayer } from '@plugins/combat/core/pvp-terms';
import { isFree } from '@plugins/combat/core/squares';
import { GROUNDS, HOSPITAL, PLAIN_RINGS, inChallengeArea } from '@plugins/minigames/duel-arena/arenas';
import type { PlayerChannel } from './player';
import { placeBystander } from './util/bystander';
import {
    AT,
    AXE,
    LOBSTER,
    RULES_SCREEN,
    RUNE_HELM,
    RUNE_KITESHIELD,
    RUNE_SCIMITAR,
    SCOREBOARD_SCREEN,
    SHORTBOW,
    VICTORY_SCREEN,
    duellists,
} from './util/duellists';

/**
 * The Duel Arena against the list of what must be so there, made from Jagex's manual (1956, archived 2 November 2006) and films of 2005 and
 * 2006 alone (research/SHOULD-BE-SO-2006.md, section 2): the lines that duel-arena.scene.test does not play. The numbers are the list's.
 */
const NO_FORFEIT = 144;
const SHIELD = 206;
const RING_TRAPDOOR = 3203;

describe('what must be so at the Duel Arena', () => {
    const d = duellists();
    const {
        one,
        two,
        begin,
        held,
        chat,
        screenOf,
        click,
        open,
        textOf,
        texts,
        seen,
        optionsOn,
        challenge,
        bringTogether,
        enterWith,
        fightOut,
    } = d;

    const axeOf = async (channel: PlayerChannel): Promise<unknown> => (await channel.look(0)).interfaces.walkable;
    const put = async (player: Player, x: number, y: number): Promise<void> => {
        player.teleport(new Position(x, y, 0));
        await d.time.advance(3);
    };

    afterEach(async () => {
        await d.scene.destroy();
    });

    it('1: shows the battle axe where one may challenge, and nowhere else, as one walks in and out', async () => {
        await begin(531, {}, {});
        // Wherever an edge can be walked over in a straight line: a tile inside, the last one, and two outside
        const { x, y, w, h } = GROUNDS;
        const along = (length: number, tiles: (at: number) => [number, number][]) => Array.from({ length }, (_, at) => tiles(at));
        const ways = [
            ...along(h, at => [-1, 0, 1, 2].map(step => [x + w - 1 + step, y + at])),
            ...along(h, at => [-1, 0, 1, 2].map(step => [x - step, y + at])),
            ...along(w, at => [-1, 0, 1, 2].map(step => [x + at, y + h - 1 + step])),
            ...along(w, at => [-1, 0, 1, 2].map(step => [x + at, y - step])),
        ].map(way => way.map(([east, north]) => new Position(east, north, 0)));
        const way = ways.find(
            tiles =>
                tiles.every(tile => isFree(one(), tile)) &&
                tiles.slice(1).every((tile, step) => one().pathfinding.canMoveTo(tiles[step], tile)),
        );
        expect(way).toBeDefined();
        const [inside, last, over, outside] = way!;
        await put(one(), inside.x, inside.y);
        await put(two(), last.x, last.y);
        expect(await axeOf(d.first)).toBe(AXE);
        expect(await optionsOn(d.first, d.scene.secondUsername)).toContain('Challenge');

        await d.first.walkTo(outside.x, outside.y);
        await d.time.advance(5);
        expect(one().position.equals(outside)).toBe(true);
        expect(inChallengeArea(one().position)).toBe(false);
        expect(await axeOf(d.first)).not.toBe(AXE);
        expect(await optionsOn(d.first, d.scene.secondUsername)).not.toContain('Challenge');

        // And one on the last tile inside cannot challenge one just over the edge
        await put(one(), over.x, over.y);
        expect(inChallengeArea(two().position)).toBe(true);
        await d.second.click((await seen(d.second, d.scene.username)).ref, 'Challenge');
        await d.time.advance(4);
        expect(await chat(d.second)).toContain('That player is not in the duel challenge area.');

        await d.first.walkTo(inside.x, inside.y);
        await d.time.advance(5);
        expect(await axeOf(d.first)).toBe(AXE);
    }, 400_000);

    it('2 to 5 and 8: a busy player, a challenge taken by challenging back, the eleven rules, and who waits for whom', async () => {
        await begin(532, {}, {});
        two().interfaceState.openWidget(SCOREBOARD_SCREEN, { slot: 'screen' });
        await d.time.advance(2);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Challenge');
        await d.time.advance(3);
        expect(await chat(d.first)).toContain('Other player is busy at the moment.');
        two().interfaceState.closeAllSlots();
        await d.time.advance(2);

        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Challenge');
        await d.time.advance(3);
        expect(await chat(d.first)).toContain('Sending duel offer...');
        expect((await d.second.look(1)).chat.some(({ text, name }) => `${name} ${text}`.includes('wishes to duel with you.'))).toBe(true);
        await d.second.click((await seen(d.second, d.scene.username)).ref, 'Challenge');
        await d.time.advance(3);
        expect([await screenOf(d.first), await screenOf(d.second)]).toEqual([RULES_SCREEN, RULES_SCREEN]);

        expect((await texts(d.first, RULES_SCREEN)).filter(text => /^(No |Fun |Obstacles)/.test(text)).sort()).toEqual(
            [
                'No Forfeit',
                'No Movement',
                'No Ranged',
                'No Melee',
                'No Magic',
                'No Drinks',
                'No Food',
                'No Prayer',
                'No Sp. Atk',
                'Fun Weapons',
                'Obstacles',
            ].sort(),
        );
        await click(d.first, RULES_SCREEN, 103);
        expect(await textOf(d.first, RULES_SCREEN, 113)).toBe('Waiting for other player...');
        expect(await textOf(d.second, RULES_SCREEN, 113)).toBe('Other player has accepted.');
    }, 400_000);

    it('refuses an attack on anybody where one challenges, in words of its own', async () => {
        await begin(539, {}, {});
        const said = jest.spyOn(one(), 'sendMessage');
        expect([inChallengeArea(one().position), canAttackPlayer(one(), two(), 'magic')]).toEqual([true, false]);
        expect(said.mock.calls).toEqual([['You cannot attack players in the challenge area.']]);
        said.mockRestore();
    }, 240_000);

    it('6, 7 and 19: either hand forbidden forbids a bow; and the loser keeps what they wear, and is healed', async () => {
        await begin(
            533,
            { equipment: { main_hand: SHORTBOW } },
            { inventory: [LOBSTER], equipment: { main_hand: RUNE_SCIMITAR, off_hand: RUNE_KITESHIELD, head: RUNE_HELM } },
        );
        const [winner, loser] = [one(), two()];
        await enterWith([SHIELD]);
        expect(winner.getEquippedItem('main_hand')).toBeNull();
        expect(held(winner)).toEqual({ [SHORTBOW]: 1 });
        expect(held(loser)).toEqual({ [LOBSTER]: 1, [RUNE_KITESHIELD]: 1 });
        await d.first.click('item:0', 'Wield');
        await d.time.advance(2);
        expect(await chat(d.first)).toContain("You can't equip that during this duel.");
        expect(winner.getEquippedItem('main_hand')).toBeNull();

        await bringTogether();
        setHitpoints(loser, 1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await fightOut(loser);
        expect(await screenOf(d.first)).toBe(VICTORY_SCREEN);
        expect(await chat(d.second)).toContain('Oh dear, you are dead!');
        expect(held(loser)).toEqual({ [LOBSTER]: 1, [RUNE_KITESHIELD]: 1 });
        expect([loser.getEquippedItem('main_hand')?.itemId, loser.getEquippedItem('head')?.itemId]).toEqual([RUNE_SCIMITAR, RUNE_HELM]);
        expect(areaContains(HOSPITAL, loser.position)).toBe(true);
        expect(hitpointsOf(loser)).toBe(maxHitpointsOf(loser));
    }, 400_000);

    it('14: only the opponent may be attacked, whoever else is in the ring; and nobody else may attack them', async () => {
        await begin(534, { equipment: { main_hand: RUNE_SCIMITAR } }, {});
        await enterWith([]);
        await bringTogether();
        const { x, y } = one().position;
        const { player: other, leave } = await placeBystander(d.scene.world, 'bystander', new Position(x - 1, y, 0));
        await d.time.advance(3);
        await d.first.click((await seen(d.first, 'bystander')).ref, 'Fight');
        await d.time.advance(4);
        expect(await chat(d.first)).toContain('You can only attack your opponent!');
        expect(combatStateOf(one()).target).toBeNull();
        expect(hitpointsOf(other)).toBe(maxHitpointsOf(other));
        expect(canAttackPlayer(other, two())).toBe(false);
        leave();
        await d.time.advance(2);

        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await d.time.advance(3);
        expect(combatStateOf(one()).target).toBe(two());
    }, 400_000);

    it('20: with No Forfeit on there is no giving up; and the scoreboard shows the duels', async () => {
        await begin(535, { equipment: { main_hand: RUNE_SCIMITAR } }, {});
        const [winner, loser] = [one(), two()];
        await enterWith([NO_FORFEIT]);
        const ring = PLAIN_RINGS.find(area => areaContains(area, loser.position))!;
        const trapdoor = { x: ring.x, y: ring.y + 7 };
        await d.second.walkTo(trapdoor.x + 1, trapdoor.y);
        await d.time.advance(30);
        await d.second.click(`object:${RING_TRAPDOOR}@${trapdoor.x},${trapdoor.y}`, 'Forfeit');
        await d.time.advance(4);
        expect((await open(d.second)).map(({ text }) => text)).toContain('This duel cannot be forfeited.');
        expect(areaContains(ring, loser.position)).toBe(true);

        await bringTogether();
        setHitpoints(loser, 1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await fightOut(loser);
        await click(d.first, VICTORY_SCREEN, 92);
        const board = { x: 3319, y: 3227 };
        const beside = [
            [0, -1],
            [1, 0],
            [-1, 0],
            [0, 1],
        ]
            .map(([dx, dy]) => new Position(board.x + dx * 2, board.y + dy * 2, 0))
            .find(tile => isFree(winner, tile))!;
        await put(winner, beside.x, beside.y);
        await d.first.click(`object:3192@${board.x},${board.y}`, 'View');
        await d.time.advance(8);
        expect(await screenOf(d.first)).toBe(SCOREBOARD_SCREEN);
        expect(
            (await texts(d.first, SCOREBOARD_SCREEN)).some(text => text.startsWith(`${winner.displayName} (`) && text.includes(' beat ')),
        ).toBe(true);
        await put(winner, AT.x, AT.y);
    }, 400_000);
});
