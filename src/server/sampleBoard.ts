import { ROUND_VALUES, type Category } from '../shared/types.js'

/**
 * Built-in boards so the game is playable without an API key.
 * Phase 2 replaces these with Claude-generated rounds; they stay as the offline
 * fallback and as the fixture the generation prompt gets judged against.
 *
 * Round 1 is aimed at the nine-year-old, round 2 at the fifteen-year-old.
 */
type Raw = [prompt: string, answer: string, ...acceptable: string[]]

const make = (round: number) => (title: string, rows: [Raw, Raw, Raw, Raw, Raw]): Category => ({
  title,
  clues: rows.map(([prompt, answer, ...acceptable], i) => ({
    value: ROUND_VALUES[round]![i]!,
    prompt,
    answer,
    acceptable,
    played: false,
  })),
})

const single = make(0)
const double = make(1)

const round1 = (): Category[] => [
  single('ANIMAL PLANET', [
    ['The male of this big African cat grows a thick mane around his head.', 'The lion', 'Lion'],
    ['This black-and-white bird cannot fly, but it swims and huddles in Antarctica.', 'The penguin', 'Penguin'],
    ['This lizard is famous for changing color to match its surroundings.', 'The chameleon', 'Chameleon'],
    ['The fastest animal on land, it can hit 70 miles an hour in short bursts.', 'The cheetah', 'Cheetah'],
    ['It spends its days in African rivers, and its closest living relative is the whale.', 'The hippopotamus', 'Hippo', 'Hippopotamus'],
  ]),
  single('SATURDAY CARTOONS', [
    ['This yellow sponge lives in a pineapple under the sea.', 'SpongeBob SquarePants', 'SpongeBob'],
    ['Phineas builds summer inventions with this stepbrother while their platypus fights evil.', 'Ferb'],
    ['A boy named Finn and a stretchy dog named Jake explore the Land of Ooo in this show.', 'Adventure Time'],
    ['Aang is the last Airbender in this Nickelodeon series.', 'Avatar: The Last Airbender', 'Avatar'],
    ["In this Cartoon Network show, a boy inherits his mother's gem and her powers.", 'Steven Universe'],
  ]),
  single('THE SOLAR SYSTEM', [
    ["It is Earth's only natural satellite.", 'The Moon', 'Moon'],
    ['Dusty and red, this neighbor of Earth is nicknamed the Red Planet.', 'Mars'],
    ['Almost exactly the size of Earth, it is the hottest planet in the solar system.', 'Venus'],
    ['This belt of rocky leftovers orbits between Mars and Jupiter.', 'The asteroid belt', 'Asteroid belt'],
    ['Tipped over on its side, this ice giant rolls around the Sun like a barrel.', 'Uranus'],
  ]),
  single('AROUND THE WORLD', [
    ['Kangaroos and koalas live in the wild only on this country-sized continent.', 'Australia'],
    ['This South American river shares its name with the rainforest around it.', 'The Amazon', 'Amazon', 'Amazon River'],
    ['Mount Everest sits on the border of China and this country.', 'Nepal'],
    ['Stretching across northern Africa, it is the largest hot desert on Earth.', 'The Sahara', 'Sahara', 'Sahara Desert'],
    ['Made of more than 17,000 islands, this country has its capital at Jakarta.', 'Indonesia'],
  ]),
  single('IN THE KITCHEN', [
    ['Along with rice and wheat, this grain on the cob feeds more of the world than almost anything.', 'Corn', 'Maize'],
    ['This Italian favorite is a flat round of dough baked with sauce and cheese on top.', 'Pizza'],
    ['Chocolate is made from the roasted beans of this tropical tree.', 'Cacao', 'Cocoa', 'The cacao tree'],
    ['This Japanese dish rolls rice and raw fish up in a sheet of seaweed.', 'Sushi'],
    ['Worth more per ounce than gold, this spice is the hand-picked threads of a crocus flower.', 'Saffron'],
  ]),
  single('SPORTS BALL', [
    ['You score in this sport by putting a ball through a hoop ten feet off the floor.', 'Basketball'],
    ['A hat trick means scoring three of these in one game of hockey or soccer.', 'Goals', 'Goal'],
    ['Held every four years, these games use a logo of five interlocking rings.', 'The Olympics', 'Olympics', 'The Olympic Games'],
    ['In baseball, three strikes gives the batter one of these.', 'A strikeout', 'Strikeout'],
    ['Every four years this tournament crowns the champion nation of soccer.', 'The World Cup', 'World Cup'],
  ]),
]

const round2 = (): Category[] => [
  double('MARVEL UNIVERSE', [
    ['Bitten by a radioactive spider, this teenager swings between New York skyscrapers.', 'Spider-Man', 'Spiderman', 'Peter Parker'],
    ['Trapped in a cave, Tony Stark builds the first suit of armor and becomes this hero.', 'Iron Man'],
    ['This Asgardian swings the hammer Mjolnir and calls down lightning.', 'Thor'],
    ["T'Challa rules this hidden African nation, the world's only source of vibranium.", 'Wakanda'],
    ['This purple titan gathers all six Infinity Stones and snaps his fingers.', 'Thanos'],
  ]),
  double('U.S. HISTORY', [
    ['He was the first president of the United States.', 'George Washington', 'Washington'],
    ['Adopted on July 4, 1776, it announced that the colonies were free of Britain.', 'The Declaration of Independence', 'Declaration of Independence'],
    ['He gave the Gettysburg Address and led the country through the Civil War.', 'Abraham Lincoln', 'Lincoln'],
    ['Bought from France in 1803, this stretch of land doubled the size of the country.', 'The Louisiana Purchase', 'Louisiana Purchase'],
    ['In 1955 she refused to give up her bus seat in Montgomery, Alabama.', 'Rosa Parks'],
  ]),
  double('MYTHS & LEGENDS', [
    ['King of the Greek gods, he hurls lightning bolts from Mount Olympus.', 'Zeus'],
    ['This Greek strongman had to complete twelve labors.', 'Hercules', 'Heracles'],
    ['Half man and half bull, it prowled a labyrinth on the island of Crete.', 'The Minotaur', 'Minotaur'],
    ["This Norse trickster is Thor's adopted brother and a constant problem.", 'Loki'],
    ['This jackal-headed Egyptian god guided the dead and weighed their hearts.', 'Anubis'],
  ]),
  double('THE HUMAN BODY', [
    ['An adult human skeleton contains 206 of these.', 'Bones', 'Bone'],
    ['Protected by the skull, this organ runs everything you think and do.', 'The brain', 'Brain'],
    ['Red blood cells carry this gas from your lungs out to the rest of your body.', 'Oxygen'],
    ['Weighing about eight pounds, it is the largest organ of the human body.', 'The skin', 'Skin'],
    ['The smallest bone in your body, the stirrup, sits inside this part of you.', 'The ear', 'Ear'],
  ]),
  double('VIDEO GAMES', [
    ['This mustachioed Nintendo plumber keeps rescuing Princess Peach.', 'Mario'],
    ['In this block-building game you mine, craft, and try not to meet a creeper.', 'Minecraft'],
    ['Pikachu and Charizard come from this Nintendo franchise about catching creatures.', 'Pokémon', 'Pokemon'],
    ['This green-clad hero of Hyrule carries the Master Sword against Ganon.', 'Link'],
    ['A hundred players drop onto an island and build ramps in this battle royale.', 'Fortnite'],
  ]),
  double('BOOKS & AUTHORS', [
    ['This bear from darkest Peru turns up at a London train station loving marmalade.', 'Paddington', 'Paddington Bear'],
    ["He wrote 'The Cat in the Hat' and 'Green Eggs and Ham'.", 'Dr. Seuss', 'Theodor Geisel'],
    ['Katniss Everdeen volunteers as tribute in this trilogy by Suzanne Collins.', 'The Hunger Games', 'Hunger Games'],
    ["Bilbo Baggins leaves his hole to hunt dragon treasure in this Tolkien novel.", 'The Hobbit', 'Hobbit'],
    ['This author sent Percy Jackson to Camp Half-Blood.', 'Rick Riordan'],
  ]),
]

export const sampleRounds = (): Category[][] => [round1(), round2()]

/**
 * Final Jeopardy clues, picked at random so back-to-back games don't repeat.
 * Deliberately easier than a real final — everyone wagers, so a question only
 * one player can answer makes for a flat ending. Phase 2 generates this too.
 */
const SAMPLE_FINALS = [
  {
    category: 'GIANTS OF NATURE',
    prompt: 'It is the largest animal that has ever lived on Earth — bigger than any dinosaur.',
    answer: 'The blue whale',
    acceptable: ['Blue whale', 'Whale'],
  },
  {
    category: 'BRIGHT IDEAS',
    prompt:
      'Thomas Edison spent years perfecting this invention, which replaced candles and gas lamps in ordinary homes.',
    answer: 'The light bulb',
    acceptable: ['Light bulb', 'The lightbulb'],
  },
  {
    category: 'WORLD LANDMARKS',
    prompt:
      'An emperor built this white marble building in India as a tomb for his wife, and it is now one of the most photographed places on Earth.',
    answer: 'The Taj Mahal',
    acceptable: ['Taj Mahal'],
  },
  {
    category: 'THE SEVEN SEAS',
    prompt: 'Covering about a third of the planet, it is the largest ocean on Earth.',
    answer: 'The Pacific Ocean',
    acceptable: ['Pacific', 'The Pacific'],
  },
]

/**
 * Everything the built-in board can put on screen. Generated games must avoid
 * all of it — "Built-in board" stays one tap away, so its clues are effectively
 * always in play even when nobody has drawn them yet.
 */
export const builtInContent = () => {
  const cats = sampleRounds().flat()
  return {
    categories: [...cats.map((c) => c.title), ...SAMPLE_FINALS.map((f) => f.category)],
    answers: [
      ...cats.flatMap((c) => c.clues.map((q) => q.answer)),
      ...SAMPLE_FINALS.map((f) => f.answer),
    ],
  }
}

export const sampleFinal = () => SAMPLE_FINALS[Math.floor(Math.random() * SAMPLE_FINALS.length)]!
