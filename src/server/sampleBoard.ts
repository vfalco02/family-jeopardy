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

/**
 * Final Jeopardy clues for the built-in board, picked at random so back-to-back
 * games don't repeat. Deliberately easier than a real final — everyone wagers,
 * so a question only one person can answer makes for a flat ending.
 * Phase 2 generates this alongside the grid.
 */
const SAMPLE_FINALS = [
  {
    category: 'GIANTS OF NATURE',
    prompt: 'It is the largest animal that has ever lived on Earth — bigger than any dinosaur.',
    answer: 'The blue whale',
    acceptable: ['Blue whale', 'Whale'],
  },
  {
    category: 'THE SOLAR SYSTEM',
    prompt: 'Sixth planet from the Sun, it is famous for the bright rings circling it.',
    answer: 'Saturn',
    acceptable: [],
  },
  {
    category: 'WORLD LANDMARKS',
    prompt:
      'An emperor built this white marble building in India as a tomb for his wife, and it is now one of the most photographed places on Earth.',
    answer: 'The Taj Mahal',
    acceptable: ['Taj Mahal'],
  },
  {
    category: 'THE HUMAN BODY',
    prompt:
      'About the size of your two fists together, this organ beats roughly 100,000 times a day.',
    answer: 'The heart',
    acceptable: ['Heart'],
  },
]

export const sampleFinal = () => SAMPLE_FINALS[Math.floor(Math.random() * SAMPLE_FINALS.length)]!
