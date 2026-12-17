// Random display names for anonymous players: a grand title, sarcastically undercut.
// "<prefix> <title>", e.g. "Discount Shakespeare", "Retired GrammarNazi", "Unhinged Capybara".
// Keep both parts short: the name card shows at most two lines.

export const WORDS = [
    // Sarcastic & Undercutting
    "Self-Proclaimed",
    "Allegedly A",
    "Award-Losing",
    "Vowelless",
    "Overconfident",
    "Semi-Literate",
    "Confidently Wrong",
    "Off-Brand",
    "Knock-Off",
    "Budget",
    "Bootleg",
    "Wannabe",
    "Part-Time",
    "Freelance",
    "Unpaid",
    "Underpaid",
    "Retired",
    "Former",
    "Honorary",
    "Accidental",
    "Overrated",
    "Unverified",
    "Clearly A",
    "Totally A",
    "Definitely A",
    "World's Okayest",
    "Probably A",

    // Medieval & Noble
    "Exiled",
    "Disgraced",
    "Ye Olde",
    "Cursed",

    // Chaotic Energy
    "Unhinged",
    "Chaotic",
];

export const NOUNS = [
    // Literary & Word Nerds
    "Shakespeare",
    "GrammarNazi",
    "English Teacher",
    "Polymath",
    "Wordsmith",
    "Lexicographer",
    "Linguist",
    "Poet",
    "Scholar",
    "Thesaurus",
    "Dictionary",
    "Prodigy",
    "Oracle",
    "Word Wizard",
    "Vowel Expert",
    "Autocorrect",
    "Scribe",

    // Medieval & Royal
    "Jester",
    "Squire",
    "Knight",
    "Alchemist",
    "Baron",

    // Animals & Chaotic Energy
    "Capybara",
    "Goblin",
    "Gremlin",
    "Raccoon",
    "Platypus",
    "Turnip",
    "Menace",
    "Tryhard",
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const generateUsername = () => {
    const noun = pick(NOUNS);
    // "Clearly A Oracle" -> "Clearly An Oracle"
    const prefix = pick(WORDS).replace(/ A$/, /^[AEIOU]/i.test(noun) ? " An" : " A");
    return `${prefix} ${noun}`;
};

export const generateUsernameExcept = (taken) => {
    let name = generateUsername();
    while (name === taken) name = generateUsername();
    return name;
};
// Bot opponents (src/bot/). Mostly a hand-written nickname, sometimes a robot word +
// one of the nouns above ("Dial-Up Shakespeare", "Clanky Lexicographer") for variety.
// Keep them under ~22 characters: the name card shows at most two lines.
export const BOT_NICKNAMES = [
    "Ctrl+Alt+Defeat",
    "Captain Autocorrect",
    "Spellcheck Steve",
    "Toaster With Opinions",
    "Sir Beeps-a-Lot",
    "Guessatron 3000",
    "404 Word Not Found",
    "Botty McBotface",
    "The Word Processor",
    "Haunted Microwave",
    "Smart Fridge",
    "Grandma's Printer",
    "Sentient Spellcheck",
    "Low-Battery Larry",
    "Dial-Up Dave",
    "Tin Can Tim",
    "Gary the Toaster",
    "Clanky Von Clank",
    "Beep Boop Bandit",
    "Robo-Nerd 5000",
    "Lexi-Con 9000",
    "Unit 5-LETTR",
    "Wi-Fi Wizard",
    "Rusty Bolts",
    "Sentient Teapot",
    "Overheating Laptop",
    "Calculator in a Hat",
    "Vacuum With Ambition",
    "Glitchy Gertrude",
    "Buffering Bernard",
    "Kettle.exe",
    "Mx. Motherboard",
    "Bytesize Bob",
    "Captcha Failure",
    "I Am Not A Robot",
    "Definitely Human",
    "Blender on Overdrive",
    "Vowel Vacuum 2000",
];

export const BOT_PREFIXES = [
    "Dial-Up",
    "Clanky",
    "Overclocked",
    "Rusty",
    "Glitchy",
    "Bluetooth",
    "Solar-Powered",
    "Beep-Boop",
    "Wind-Up",
    "Pocket",
    "Turbo",
    "Low-Battery",
    "Buffering",
    "Factory-Reset",
    "Mechanical",
];

export const generateBotName = (avoid) => {
    let name;
    do{
        name = Math.random() < 0.75 ? pick(BOT_NICKNAMES) : `${pick(BOT_PREFIXES)} ${pick(NOUNS)}`;
    }while(name === avoid);
    return name;
};
