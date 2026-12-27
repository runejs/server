export type Tile = [x: number, y: number];
export interface Way {
    id: number;
    option: string;
    from: Tile;
    to: Tile;
}

/** From Burthorpe over Death Plateau, through the arena and the pass, to Trollheim. */
export const UP: Way[] = [
    { id: 3723, option: 'Climb', from: [2880, 3593], to: [2880, 3596] },
    { id: 3748, option: 'Climb', from: [2857, 3611], to: [2857, 3613] },
    { id: 3790, option: 'Climb', from: [2858, 3627], to: [2861, 3627] },
    { id: 3791, option: 'Climb', from: [2877, 3623], to: [2880, 3623] },
    { id: 3783, option: 'Open', from: [2896, 3619], to: [2897, 3619] },
    { id: 3786, option: 'Open', from: [2917, 3628], to: [2917, 3629] },
    { id: 3757, option: 'Enter', from: [2904, 3643], to: [2907, 10019] },
    { id: 3758, option: 'Exit', from: [2907, 10035], to: [2908, 3654] },
];
/** And back. */
export const HOME: Way[] = [
    { id: 3757, option: 'Enter', from: [2908, 3654], to: [2907, 10035] },
    { id: 3758, option: 'Exit', from: [2907, 10019], to: [2904, 3643] },
    { id: 3785, option: 'Open', from: [2916, 3629], to: [2916, 3628] },
    { id: 3782, option: 'Open', from: [2897, 3618], to: [2896, 3618] },
    { id: 3790, option: 'Climb', from: [2880, 3623], to: [2877, 3623] },
    { id: 3791, option: 'Climb', from: [2861, 3627], to: [2858, 3627] },
    { id: 3748, option: 'Climb', from: [2857, 3613], to: [2857, 3611] },
    { id: 3722, option: 'Climb', from: [2880, 3596], to: [2880, 3593] },
];
/** From behind the stronghold's secret door down to Burthorpe. */
export const FROM_THE_BACK: Way[] = [{ id: 3748, option: 'Climb', from: [2833, 3629], to: [2833, 3627] }, ...HOME.slice(-2)];
