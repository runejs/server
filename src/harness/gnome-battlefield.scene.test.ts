import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onFightStart } from '@plugins/combat/core/combat-loop';
import { combatStateOf, hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { distanceToFootprint } from '@plugins/combat/core/reach';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The battle north of the Tree Gnome Village with its own people, as the recordings of it have it (plans/server/review/place-battlefield.md): watched from
 * among them for a while, then joined, then left behind.
 */
describe("the gnomes' battlefield", () => {
    const FIELD = { x: 2526, y: 3232 };
    const WATCHED = 200;
    /** Longer, if it takes that for enough of the battle to be seen; how much there is of it in 200 ticks is chance. */
    const WATCHED_AT_MOST = 1500;
    /** Nearer than anybody has to be to be seen going about. */
    const NEAR = 10;
    const [SHOOTS, POUNDS, LUNGES] = [190, 401, 429];
    const [BOW, MACE, SPEAR, STRUCK_GNOME, ARROW_STRIKES] = [2693, 2567, 2562, 455, 455];
    const CRIES = ['Tally ho!', 'Get out of our lands!', "You won't take us without a fight!"];
    const TROOPERS_CRIES = ['Argh, get the gnome!', 'Get off me, ya little pest!', "You'll regret that!"];

    interface Sound {
        tick: number;
        id: number;
        delay: number;
        radius: number;
    }

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let self: Player;
    let tick = 0;
    const begun: { who: Npc; tiles: number }[] = [];
    const blows: { tick: number; who: Npc; movement: number }[] = [];
    const cries: { tick: number; who: Npc; line: string }[] = [];
    const heard: Sound[] = [];
    const fallen: { at: Position; left: number }[] = [];

    const isTrooper = ({ id }: Npc): boolean => id === 2245 || id === 2246;
    const isFighter = (actor: Actor | null): actor is Npc => actor instanceof Npc && actor.id >= 2245 && actor.id <= 2252;
    const fighters = (): Npc[] => activeWorld.npcList.filter(isFighter);
    const tilesBetween = (one: Actor, other: Actor): number =>
        Math.max(Math.abs(one.position.x - other.position.x), Math.abs(one.position.y - other.position.y));
    const lyingOn = (at: Position): number => self.instance.getTileModifications(at).mods.worldItems?.length ?? 0;

    /** How long each waited from one blow of this kind to the next. */
    const waitsBetween = (movement: number): number[] => {
        const waits: number[] = [];
        const last = new Map<Npc, number>();
        for (const blow of blows.filter(each => each.movement === movement)) {
            if (last.has(blow.who)) {
                waits.push(blow.tick - last.get(blow.who)!);
            }
            last.set(blow.who, blow.tick);
        }
        return waits;
    };
    const heardWith = (id: number, delay: number): Sound[] => heard.filter(sound => sound.id === id && sound.delay === delay);
    /** Whether there is enough of all that is asked about below. */
    const hasSeenEnough = (): boolean =>
        begun.length > 10 &&
        [SHOOTS, POUNDS, LUNGES].every(movement => waitsBetween(movement).length >= 5) &&
        [BOW, MACE, SPEAR, STRUCK_GNOME].every(id => heardWith(id, 0).length > 0) &&
        [51, 56].every(delay => heardWith(ARROW_STRIKES, delay).length > 0) &&
        [true, false].every(side => cries.some(({ who }) => isTrooper(who) === side)) &&
        fallen.length > 0;

    /** A tick of the battle, with what is seen and heard of it written down. */
    const plays = async (): Promise<void> => {
        const falling = fighters().filter(isDying);
        const { observations } = await time.advance(1);
        tick++;
        for (const { type, soundId, delay, radius } of observations) {
            if (type === 'message.PlaySoundAtPosition') {
                heard.push({ tick, id: Number(soundId), delay: Number(delay), radius: Number(radius) });
            }
        }
        for (const npc of falling) {
            if (!npc.exists) {
                fallen.push({ at: npc.position, left: lyingOn(npc.position) });
            }
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 88, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: FIELD,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
        });
        const moves = Npc.prototype.playAnimation;
        jest.spyOn(Npc.prototype, 'playAnimation').mockImplementation(function (this: Npc, animation) {
            const movement = typeof animation === 'number' ? animation : (animation?.id ?? -1);
            if (isFighter(this) && [SHOOTS, POUNDS, LUNGES].includes(Number(movement))) {
                blows.push({ tick, who: this, movement: Number(movement) });
            }
            return moves.call(this, animation);
        });
        // Asked as he turns on his foe: by the end of the tick either may have stepped
        onFightStart('gnome-battlefield-scene', (who, foe) => {
            if (isFighter(who) && isFighter(foe) && !combatStateOf(who).attackers.has(foe)) {
                begun.push({ who, tiles: distanceToFootprint(who, foe) });
            }
        });
        const says = Npc.prototype.say;
        jest.spyOn(Npc.prototype, 'say').mockImplementation(function (this: Npc, line) {
            if (isFighter(this)) {
                cries.push({ tick, who: this, line });
            }
            return says.call(this, line);
        });
        ({ player, time } = await scene.begin());
        self = scene.world.findPlayer(scene.username)!;
        for (let i = 0; i < WATCHED || (i < WATCHED_AT_MOST && !hasSeenEnough()); i++) {
            await plays();
        }
    }, 900_000);

    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    it('begins between a gnome and a trooper one or two tiles apart, and mostly by the gnome', () => {
        expect(begun.length).toBeGreaterThan(10);
        expect(begun.map(({ tiles }) => tiles).filter(tiles => tiles > 2)).toEqual([]);
        expect(begun.filter(({ who }) => !isTrooper(who)).length).toBeGreaterThan(begun.length / 2);
    });

    it('has a gnome shoot every four ticks, and the troopers strike every five with the mace and six with the spear', () => {
        expect([SHOOTS, POUNDS, LUNGES].map(movement => Math.min(...waitsBetween(movement)))).toEqual([4, 5, 6]);
    });

    it('is heard ten tiles around: the bow, the arrow as it strikes, the mace and the spear, and a gnome struck', () => {
        for (const [id, delay] of [
            [BOW, 0],
            [MACE, 0],
            [SPEAR, 0],
            [STRUCK_GNOME, 0],
        ]) {
            expect(heardWith(id, delay).length).toBeGreaterThan(0);
        }
        // With each arrow one that is heard as it lands, 51 client cycles on from beside him, 56 over two tiles
        const arrows = heard.filter(({ id, delay }) => id === ARROW_STRIKES && delay > 0);
        expect(heardWith(ARROW_STRIKES, 51).length).toBeGreaterThan(0);
        expect(heardWith(ARROW_STRIKES, 56).length).toBeGreaterThan(0);
        expect(new Set(arrows.map(({ delay }) => (delay - 51) % 5))).toEqual(new Set([0]));
        expect(new Set([...arrows, ...[BOW, MACE, SPEAR].flatMap(id => heardWith(id, 0))].map(({ radius }) => radius))).toEqual(
            new Set([10]),
        );
    });

    it('has the gnomes cry out as they shoot and the troopers after a blow, each with words of their own', () => {
        const [troopers, gnomes] = [cries.filter(({ who }) => isTrooper(who)), cries.filter(({ who }) => !isTrooper(who))];
        expect(gnomes.length).toBeGreaterThan(0);
        expect(troopers.length).toBeGreaterThan(0);
        const withABlow = (cry: (typeof cries)[number]) => blows.some(({ who, tick }) => who === cry.who && tick === cry.tick);
        expect(gnomes.every(cry => CRIES.includes(cry.line) && withABlow(cry))).toBe(true);
        expect(troopers.every(({ line }) => TROOPERS_CRIES.includes(line))).toBe(true);
    });

    it('leaves nothing where one falls to the other side, and gives the one who looks on nothing for it', () => {
        expect(fallen.length).toBeGreaterThan(0);
        expect(fallen.filter(({ left }) => left > 0)).toEqual([]);
        expect(self.skills.attack.levelForExp).toBe(99);
        expect(self.skills.attack.exp).toBe(self.skills.getExpForLevel(99));
        expect(combatStateOf(self).attackers.size).toBe(0);
    });

    it('has who loses his foe to another hand, a stone of the catapult, let go and go about again', async () => {
        const duel = (): Npc[] | undefined => {
            const trooper = fighters().find(npc => {
                const { target } = combatStateOf(npc);
                const isFighting = isFighter(target) && !isDying(target) && combatStateOf(target).target === npc;
                // Near by: nobody goes about whom nobody is there to see
                return isTrooper(npc) && !isDying(npc) && isFighting && tilesBetween(npc, self) <= NEAR;
            });
            return trooper && [trooper, combatStateOf(trooper).target as Npc];
        };
        while (!duel()) {
            await plays();
        }
        const [trooper, gnome] = duel()!;
        dealDamage(gnome, { damage: hitpointsOf(gnome), unowned: true });
        for (let i = 0; i < 10 && gnome.exists; i++) {
            await plays();
        }
        expect(gnome.exists).toBe(false);
        expect(lyingOn(gnome.position)).toBe(0);
        expect(combatStateOf(trooper).target).not.toBe(gnome);
        const stood = trooper.position.copy();
        for (let i = 0; i < 100 && trooper.exists && !combatStateOf(trooper).target && trooper.position.equals(stood); i++) {
            await plays();
        }
        expect(!trooper.exists || combatStateOf(trooper).target !== null || !trooper.position.equals(stood)).toBe(true);
    }, 300_000);

    /** Clicks a trooper in a fight who can be clicked where he stands now: they fall, and step behind one another. */
    const strikesOne = async (): Promise<Npc> => {
        // From above, and round about: which way the camera looks at first is chance
        await player.camera('up', 45);
        for (let tries = 0; tries < 200; tries++) {
            await plays();
            const { entities } = await player.look(8);
            const inFights = fighters().filter(each => isTrooper(each) && !isDying(each) && isFighter(combatStateOf(each).target));
            for (const npc of inFights) {
                const ref = entities.find(({ index }) => index === npc.worldIndex)?.ref;
                const menu = ref ? await player.menuFor(ref).catch(() => null) : null;
                if (ref && menu?.options.includes('Attack')) {
                    await player.click(ref, 'Attack');
                    return npc;
                }
            }
            await player.camera('left', 20);
            const [nearest] = inFights.sort((one, other) => tilesBetween(one, self) - tilesBetween(other, self));
            if (nearest && tilesBetween(nearest, self) > 5 && !self.walkingQueue.moving()) {
                await player.walkTo(nearest.position.x, nearest.position.y);
            }
        }
        throw new Error('nobody to strike in two hundred ticks');
    };

    it('lets the player strike a trooper who has a fight already, and the kill and the bones are theirs', async () => {
        const exp = (): number => self.skills.attack.exp + self.skills.strength.exp + self.skills.defence.exp;
        let hurt = 0;
        // His foe may fell him before a blow of theirs has told: that is nobody's kill, and another is struck
        for (let kills = 0; kills < 12 && !hurt; kills++) {
            const before = exp();
            const trooper = await strikesOne();
            for (let i = 0; i < 100 && trooper.exists; i++) {
                await plays();
                hurt = Math.max(hurt, combatStateOf(trooper).damageLog.get(self) ?? 0);
            }
            expect(trooper.exists).toBe(false);
            expect(exp() > before).toBe(hurt > 0);
            expect(lyingOn(trooper.position) > 0).toBe(hurt > 0);
        }
        expect(hurt).toBeGreaterThan(0);
    }, 300_000);

    it('is over soon after nobody is there to see it', async () => {
        self.teleport(new Position(3222, 3218, 0));
        for (let i = 0; i < 20; i++) {
            await plays();
        }
        blows.length = 0;
        for (let i = 0; i < 50; i++) {
            await plays();
        }
        expect(blows).toEqual([]);
        expect(
            fighters()
                .filter(npc => combatStateOf(npc).target || npc.interaction.active)
                .map(({ key }) => key),
        ).toEqual([]);
    }, 300_000);
});
