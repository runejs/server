/** Everybody of the Barbarian Village who fights: the men and women of 2001, and those the village was filled with later. */
export const BARBARIANS: readonly string[] = [
    'rs:barbarian',
    'rs:barbarian_woman',
    ...[3246, 3247, 3248, 3249, 3250, 3251, 3252, 3253, 3255, 3256, 3257, 3258, 3259, 3260, 3261, 3262, 3263].map(
        id => `rs:barbarian:${id}`,
    ),
];
