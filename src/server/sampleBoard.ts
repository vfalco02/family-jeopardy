import { VALUES, type Category } from '../shared/types.js'

/**
 * Built-in board so the game is playable without an API key.
 * Phase 2 replaces this with Claude-generated boards; this one stays as the
 * offline fallback and as the fixture the prompt is judged against.
 */
type Raw = [prompt: string, answer: string, ...acceptable: string[]]

const make = (title: string, rows: [Raw, Raw, Raw, Raw, Raw]): Category => ({
  title,
  clues: rows.map(([prompt, answer, ...acceptable], i) => ({
    value: VALUES[i]!,
    prompt,
    answer,
    acceptable,
    played: false,
  })),
})

export const sampleBoard = (): Category[] => [
  make('ANIMAL KINGDOM', [
    ['The tallest land animal in the world, its tongue alone can be 20 inches long.', 'Giraffe'],
    ['A group of these pink wading birds is called a flamboyance.', 'Flamingos', 'Flamingo'],
    ['It is the only mammal capable of true, sustained flight.', 'A bat', 'Bat', 'Bats'],
    [
      'Despite its zebra-striped legs, this shy African animal is a close relative of the giraffe.',
      'Okapi',
    ],
    ['This eight-armed ocean creature has three hearts and blue blood.', 'Octopus'],
  ]),
  make('WORLD CAPITALS', [
    ['The Eiffel Tower rises over this capital of France.', 'Paris'],
    ['This capital of Japan was known as Edo until 1868.', 'Tokyo'],
    ["Australia's capital is neither Sydney nor Melbourne, but this planned city.", 'Canberra'],
    ['At roughly 12,000 feet, this Bolivian seat of government is the highest capital on Earth.', 'La Paz'],
    ["Sitting on the Nile, this capital's Arabic name means 'the victorious'.", 'Cairo'],
  ]),
  make('SPACE CASE', [
    ['It is the closest planet to the Sun.', 'Mercury'],
    ['Neil Armstrong stepped onto the Moon during this 1969 mission.', 'Apollo 11'],
    ["This planet's Great Red Spot is a storm bigger than all of Earth.", 'Jupiter'],
    ['Launched in 1990 and named for an American astronomer, it orbits Earth taking pictures.', 'The Hubble Space Telescope', 'Hubble'],
    ['In 2006 astronomers demoted this icy world to dwarf planet status.', 'Pluto'],
  ]),
  make('WORD PLAY', [
    ["A word spelled the same forwards and backwards, like 'racecar'.", 'A palindrome', 'Palindrome'],
    ["'Buzz', 'splash', and 'hiss' are all examples of this sound-imitating device.", 'Onomatopoeia'],
    ["Comparing two things using 'like' or 'as' creates this figure of speech.", 'A simile', 'Simile'],
    ["A word meaning the opposite of another — 'hot' is one of these for 'cold'.", 'An antonym', 'Antonym'],
    ["Rearrange the letters of 'listen' and you get 'silent', making the two of them these.", 'Anagrams', 'Anagram'],
  ]),
  make('ANCIENT HISTORY', [
    ['These pointed stone tombs at Giza were built for Egyptian pharaohs.', 'The pyramids', 'Pyramids'],
    ['This Italian volcano buried the city of Pompeii in 79 A.D.', 'Mount Vesuvius', 'Vesuvius'],
    ['Legend says twin brothers Romulus and Remus founded this city.', 'Rome'],
    ['Found in 1799, this inscribed slab became the key to reading hieroglyphs.', 'The Rosetta Stone', 'Rosetta Stone'],
    ['By the age of 30 this Macedonian king had conquered from Greece to India.', 'Alexander the Great', 'Alexander'],
  ]),
  make('ON SCREEN', [
    ['This green ogre shares his swamp with a very talkative donkey.', 'Shrek'],
    ['In this Pixar film a rat named Remy becomes a chef in Paris.', 'Ratatouille'],
    ['Hogwarts is the school at the center of this book and film series.', 'Harry Potter'],
    ['This 1993 film brought dinosaurs back to life on Isla Nublar.', 'Jurassic Park'],
    ["This Japanese animation studio co-founded by Hayao Miyazaki made 'My Neighbor Totoro'.", 'Studio Ghibli', 'Ghibli'],
  ]),
]

/** Final Jeopardy clue for the built-in board. Phase 2 generates this alongside the grid. */
export const sampleFinal = () => ({
  category: 'WORLD-CHANGING INVENTIONS',
  prompt:
    'Built in Germany around 1440, this machine let a single workshop produce more books in a year than a monastery could copy by hand in a lifetime.',
  answer: 'The printing press',
  acceptable: ['Printing press', "Gutenberg's printing press", 'Movable type'],
})
