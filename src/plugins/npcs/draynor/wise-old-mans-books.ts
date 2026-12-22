/**
 * The three books on the Wise Old Man's shelves, word for word from the OSRS wiki's transcripts. They were there by October
 * 2006: the strange book and the book of folklore since 6 June 2005, the book on chickens since 15 March 2006 (their wiki
 * pages), and all three are in the 435 cache. An empty line stands between paragraphs.
 *
 * They are read in the cache's fifteen-line book: with it, and not with its eleven-line one, they take as many pages as in
 * the wiki's pictures of them (two double pages, two, one and two for the strange book's sections).
 */
export const STRANGE_BOOK_SECTIONS: { title: string; text: string }[] = [
    {
        title: 'Perception and Reality',
        text: `... which leads us to the new definition of knowledge as a belief that is both reliably generated and true.||Our senses tell us about the world, but to what extent are they reliable? One witness may perceive the weather to be hot, but another witness may consider it to be quite cold.||Perception of colour may be similarly affected, as the reader may demonstrate by staring at a piece of brightly-coloured paper. When the paper is removed, the reader may find that everything else appears to be a slightly different colour from normal.||We may conclude from this that, although we are sensing some intrinsic property of the object under examination, qualities such as colour and temperature are NOT intrinsic.||Henceforth we recommend that the reader consider them to be Secondary qualities. The quantity of caloric within the object that gives it this perceived temperature truly is intrinsic to the object, so this may be considered a Primary quality.||In the following chapter we will examine the implications of this distinction for the study of natural philosophy.`,
    },
    {
        title: 'Certainty and Assumption',
        text: `In this chapter we aim to examine the extent to which our senses give us a reliable impression of the world in which we live.||Although we may believe that we are seeing and hearing things that exist, we may be deceived by our senses, as every keen drinker will have experienced! But if our senses may be deceived, what can we trust?||We may perhaps try to rely only on logical deductions and mathematical principles. Yet it is even possible that some fiend may have confused our minds to the extent that we are making false deductions without being aware of this.||We therefore present the following statement as the only piece of knowledge about which we cannot possibly be deceived: 'I EXIST'||Although all information gained through use of our senses and minds may be distorted, no self-aware being can be led to believe that it does not exist. It may not be the man or woman it believes itself to be, but it can never question its own existence in some form.||In the following chapter we will discuss ways in which one may attempt to demonstrate the existence of a world outside of one's own consciousness.`,
    },
    {
        title: 'Graphical solution of mathematical problems',
        text: `A simple graph containing an x-axis and a y-axis may be used to represent equations similar to the following: x + 3y = 5||For every 'x' and 'y' that satisfy the equation (such as x = 2, y = 1 or x = 5, y = 0 for the above example), the points 'x,y' may be plotted on the graph, and it will be found that they form a line.||If a second equation of this form is plotted on the same graph, the two lines may cross at some point.||Any point where the two lines cross will be given by some 'x' and 'y' that fits both equations.||Readers are invited to create two such equations and try it for themselves!`,
    },
    {
        title: "Readers' Comments",
        text: `(This page left blank for readers' comments)||... better now, walls look decent, nice and elegant. Those new lanterns were a rip-off, blasted dwarf craftsmen. Still, not a problem for me!||Even got my old Saradomin armour gilded, beautiful gold edges on it now. No-one else's going to have armour like that, that'll make them think, heh heh heh...||Lick of gold-leaf here and there, even my globe looks smarter now, maybe that bath screen was a bit much? No, I saw it, I wanted it, it's mine. Vidi, volui, mihi est! Still don't know what that 'thing' is, but it looks nice on my desk. Probably some kind of transport? Must run off hot air or dragon flatulence?||Running a bit short of runes now. Those wizards over to the south always seem to have plenty, but will they spare me some? Bah! Not a chance, poxy mage scum!||Perhaps another little expedition is needed - they all look pretty weedy over there...`,
    },
];

export const BOOK_OF_FOLKLORE = {
    title: 'The Myth of the Elder-dragons',
    text: `Although the Elder-dragons are generally considered to be a myth, stories tell of an ancient race that dwelt on Gielinor before any other. In some arcane way their lifeforce was linked to the life of the world itself; it is written that, as long as the Elder-dragons continue to live, the world shall not end.||However, sceptics claim that the myth of the Elder-dragons was invented to cast doubt on claims that this realm was lifeless until the gods first arrived.`,
};

export const BOOK_ON_CHICKENS = {
    title: 'The Origins of the Bird of Evil',
    text: `Many are the rumours and tales surrounding this foul beast.||The earliest of these tales seems to date back to the time of the Mahjarrat. It is a story about a mad mage, who attempts to summon a demon and bind it to his will. Unfortunately his spell failed and all that appeared was one confused chicken. In a fit of anger at his failure the mage banished the chicken to the Abyss. The chicken however appears to have survived and grown in power. Years later, when the mage cast another spell of summoning, the chicken appeared! The story does not tell of what became of the mage.||Another popular tale tells of a chicken of higher than average mental ability. Realising that it and its kind were prisoners in their coops he organised a rebellion against the human farmers. The farmers, of course, simply slaughtered the rebellious chickens. However, the Evil Chicken escaped. Blaming its brethren for the coup's failure it swore revenge on all chickens and all humans.||The Chicken can strike anybody, anywhere. It is said that a coven worships this fell fowl and have even built a shrine to it. The exact location of this shrine is unknown, but is rumoured to be in the fairyworlds. Further rumour suggests that his lair is guarded by some fearsome beasts, but it may be reached by making a tasty offering... whatever that may be.`,
};
