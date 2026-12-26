import type { AttackType } from '@engine/action/pipe/combat-modifier.action';

/**
 * An attack stone: "carefully constructed to respond differently to stabbing, slashing and crushing. If it takes enough damage in any of these three forms it
 * shatters, and the player who struck that blow wins" (the game book). How much, and when it cracks, is recorded (OSRS, rsprox 2761, 14 stones).
 */
const STYLES = ['crush', 'stab', 'slash'] as const;
type Style = (typeof STYLES)[number];

export class AttackStone {
    private readonly taken: Record<Style, number> = { crush: 0, stab: 0, slash: 0 };

    public constructor(private readonly bears: number) {}

    /** UNVERIFIED (MF-159): that arrows and spells do nothing to it. The game book names three forms of damage; nobody is recorded shooting at one. */
    public take(damage: number, type: AttackType | undefined): void {
        const style = STYLES.find(each => each === type);
        if (style) {
            this.taken[style] += damage;
        }
    }

    public get shattered(): boolean {
        return STYLES.some(style => this.taken[style] >= this.bears);
    }

    /** How far each style has cracked it, from nought to three: over a quarter, over a half, over three quarters. */
    public get cracks(): number[] {
        return STYLES.map(style => [1, 2, 3].filter(quarters => this.taken[style] * 4 > this.bears * quarters).length);
    }
}
