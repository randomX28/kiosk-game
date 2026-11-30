/**
 * Quiz Battle question bank. The FIRST answer is the correct one; answers are
 * shuffled on screen. Keep answers short (they're shown in 4 boxes) and
 * questions under ~90 characters so they fit in two or three lines.
 *
 * To add your own (e.g. about your institution's history), just append to
 * this list and rebuild.
 */
export interface Question {
  q: string;
  /** [correct, wrong, wrong, wrong] */
  a: [string, string, string, string];
}

export const QUESTIONS: Question[] = [
  // ---- Science & nature
  { q: 'Which planet is known as the Red Planet?', a: ['Mars', 'Venus', 'Jupiter', 'Mercury'] },
  { q: 'What is the chemical symbol for gold?', a: ['Au', 'Ag', 'Gd', 'Go'] },
  { q: 'How many legs does a spider have?', a: ['8', '6', '10', '12'] },
  {
    q: 'What gas do plants absorb from the air?',
    a: ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Helium'],
  },
  {
    q: 'What is the largest planet in our solar system?',
    a: ['Jupiter', 'Saturn', 'Neptune', 'Earth'],
  },
  { q: 'What is the hardest natural substance?', a: ['Diamond', 'Iron', 'Quartz', 'Granite'] },
  { q: 'At sea level, water boils at…', a: ['100 °C', '90 °C', '120 °C', '80 °C'] },
  { q: 'Which organ pumps blood around the body?', a: ['Heart', 'Liver', 'Lungs', 'Kidney'] },
  {
    q: 'What is the closest star to Earth?',
    a: ['The Sun', 'Sirius', 'Polaris', 'Proxima Centauri'],
  },
  { q: 'Which is the largest ocean on Earth?', a: ['Pacific', 'Atlantic', 'Indian', 'Arctic'] },
  { q: 'H₂O is the formula for…', a: ['Water', 'Salt', 'Hydrogen peroxide', 'Sugar'] },
  { q: 'How many bones are in the adult human body?', a: ['206', '186', '226', '306'] },
  { q: 'Which is the fastest land animal?', a: ['Cheetah', 'Lion', 'Horse', 'Greyhound'] },
  { q: 'Which planet has the most famous rings?', a: ['Saturn', 'Mars', 'Venus', 'Mercury'] },
  { q: 'What do bees make?', a: ['Honey', 'Silk', 'Milk', 'Wax paper'] },
  { q: 'Which is the largest mammal?', a: ['Blue whale', 'Elephant', 'Giraffe', 'Hippo'] },
  { q: 'Light travels fastest through…', a: ['A vacuum', 'Water', 'Glass', 'Air'] },
  { q: 'What is the boiling point of water in °F?', a: ['212 °F', '100 °F', '180 °F', '32 °F'] },
  {
    q: 'Which part of the plant makes food using sunlight?',
    a: ['Leaf', 'Root', 'Stem', 'Flower'],
  },
  {
    q: 'Which blood cells fight infection?',
    a: ['White cells', 'Red cells', 'Platelets', 'Plasma'],
  },

  // ---- Maths & logic
  { q: 'What is 7 × 8?', a: ['56', '54', '64', '48'] },
  { q: 'How many sides does a hexagon have?', a: ['6', '5', '7', '8'] },
  { q: 'What is the square root of 144?', a: ['12', '14', '11', '16'] },
  { q: 'What is 15% of 200?', a: ['30', '15', '20', '35'] },
  { q: 'How many minutes are in 3 hours?', a: ['180', '120', '160', '200'] },
  { q: 'What is the next prime number after 7?', a: ['11', '9', '13', '10'] },
  { q: 'A century is how many years?', a: ['100', '10', '1000', '50'] },
  { q: 'How many degrees are in a right angle?', a: ['90', '180', '45', '60'] },
  { q: 'What is 1000 ÷ 8?', a: ['125', '120', '130', '115'] },
  { q: 'Roman numeral C stands for…', a: ['100', '50', '500', '1000'] },
  { q: 'How many zeros are in one million?', a: ['6', '5', '7', '9'] },
  { q: 'What is 2 to the power of 10?', a: ['1024', '1000', '512', '2048'] },

  // ---- Geography
  { q: 'What is the capital of Japan?', a: ['Tokyo', 'Kyoto', 'Osaka', 'Seoul'] },
  { q: 'Which is the longest river in India?', a: ['Ganga', 'Godavari', 'Yamuna', 'Krishna'] },
  { q: 'What is the capital of Australia?', a: ['Canberra', 'Sydney', 'Melbourne', 'Perth'] },
  {
    q: 'Mount Everest lies on the border of Nepal and…',
    a: ['China', 'India', 'Bhutan', 'Pakistan'],
  },
  {
    q: 'Which is the largest desert in the world (hot)?',
    a: ['Sahara', 'Thar', 'Gobi', 'Kalahari'],
  },
  { q: 'Which country has the most people?', a: ['India', 'China', 'USA', 'Indonesia'] },
  { q: 'What is the capital of Canada?', a: ['Ottawa', 'Toronto', 'Vancouver', 'Montreal'] },
  { q: 'How many continents are there?', a: ['7', '5', '6', '8'] },
  {
    q: 'Which Indian state has the longest coastline?',
    a: ['Gujarat', 'Kerala', 'Tamil Nadu', 'Goa'],
  },
  { q: 'The Eiffel Tower is in which city?', a: ['Paris', 'Rome', 'London', 'Berlin'] },
  { q: 'Which is the smallest continent?', a: ['Australia', 'Europe', 'Antarctica', 'S. America'] },
  { q: 'What is the capital of Egypt?', a: ['Cairo', 'Giza', 'Alexandria', 'Luxor'] },
  {
    q: 'The Statue of Liberty is in which city?',
    a: ['New York', 'Washington', 'Boston', 'Chicago'],
  },
  { q: 'Which is the largest country by area?', a: ['Russia', 'Canada', 'China', 'USA'] },

  // ---- India
  {
    q: 'Who wrote India’s national anthem?',
    a: ['Rabindranath Tagore', 'Bankim Chandra', 'Sarojini Naidu', 'Iqbal'],
  },
  { q: 'What is India’s national animal?', a: ['Tiger', 'Lion', 'Elephant', 'Peacock'] },
  { q: 'What is India’s national bird?', a: ['Peacock', 'Parrot', 'Eagle', 'Sparrow'] },
  { q: 'In which year did India become independent?', a: ['1947', '1950', '1942', '1945'] },
  { q: 'Which city is home to the Taj Mahal?', a: ['Agra', 'Delhi', 'Jaipur', 'Lucknow'] },
  { q: 'India’s Constitution came into effect in…', a: ['1950', '1947', '1949', '1952'] },
  {
    q: 'Who was India’s first Prime Minister?',
    a: ['Jawaharlal Nehru', 'Sardar Patel', 'Rajendra Prasad', 'Indira Gandhi'],
  },
  { q: 'How many spokes are in the Ashoka Chakra?', a: ['24', '12', '18', '32'] },
  {
    q: 'Which ISRO mission landed near the Moon’s south pole?',
    a: ['Chandrayaan-3', 'Mangalyaan', 'Chandrayaan-1', 'Aditya-L1'],
  },
  {
    q: 'Who is known as the Missile Man of India?',
    a: ['A. P. J. Abdul Kalam', 'Vikram Sarabhai', 'C. V. Raman', 'Homi Bhabha'],
  },
  {
    q: 'Which Indian won the Nobel Prize in Physics in 1930?',
    a: ['C. V. Raman', 'S. N. Bose', 'J. C. Bose', 'Meghnad Saha'],
  },
  { q: 'What is the currency of India?', a: ['Rupee', 'Taka', 'Dinar', 'Rial'] },
  {
    q: 'Which festival is known as the festival of lights?',
    a: ['Diwali', 'Holi', 'Onam', 'Pongal'],
  },

  // ---- History & people
  {
    q: 'Who painted the Mona Lisa?',
    a: ['Leonardo da Vinci', 'Picasso', 'Van Gogh', 'Michelangelo'],
  },
  {
    q: 'Who was the first person to walk on the Moon?',
    a: ['Neil Armstrong', 'Buzz Aldrin', 'Yuri Gagarin', 'John Glenn'],
  },
  {
    q: 'Who proposed the theory of relativity?',
    a: ['Albert Einstein', 'Isaac Newton', 'Galileo', 'Niels Bohr'],
  },
  {
    q: 'Who was the first person in space?',
    a: ['Yuri Gagarin', 'Neil Armstrong', 'Alan Shepard', 'Valentina Tereshkova'],
  },
  {
    q: 'Who invented the telephone (first US patent)?',
    a: ['Alexander Graham Bell', 'Thomas Edison', 'Nikola Tesla', 'Marconi'],
  },
  { q: 'Who wrote "Romeo and Juliet"?', a: ['Shakespeare', 'Dickens', 'Homer', 'Tolstoy'] },
  { q: 'The Great Wall is in which country?', a: ['China', 'India', 'Mongolia', 'Japan'] },
  {
    q: 'Who discovered penicillin?',
    a: ['Alexander Fleming', 'Louis Pasteur', 'Marie Curie', 'Edward Jenner'],
  },
  {
    q: 'Who was the first woman to win a Nobel Prize?',
    a: ['Marie Curie', 'Mother Teresa', 'Rosalind Franklin', 'Ada Lovelace'],
  },

  // ---- Sport & games
  { q: 'How many players are on a cricket team on the field?', a: ['11', '9', '10', '12'] },
  { q: 'How many players does a football (soccer) team field?', a: ['11', '10', '9', '12'] },
  {
    q: 'How often are the Summer Olympics held?',
    a: ['Every 4 years', 'Every 2 years', 'Every year', 'Every 5 years'],
  },
  { q: 'In chess, which piece can only move diagonally?', a: ['Bishop', 'Rook', 'Knight', 'King'] },
  { q: 'How many rings are on the Olympic flag?', a: ['5', '4', '6', '7'] },
  { q: 'A score of zero in tennis is called…', a: ['Love', 'Nil', 'Duck', 'Zip'] },
  { q: 'How many squares are on a chessboard?', a: ['64', '32', '81', '100'] },
  { q: 'In cricket, how many balls are in an over?', a: ['6', '5', '8', '4'] },

  // ---- Technology & everyday
  {
    q: 'What does "www" stand for?',
    a: ['World Wide Web', 'Wide World Web', 'Web World Wide', 'World Web Wide'],
  },
  {
    q: 'What does CPU stand for?',
    a: [
      'Central Processing Unit',
      'Computer Power Unit',
      'Central Program Utility',
      'Core Processing Unit',
    ],
  },
  { q: 'How many bits are in a byte?', a: ['8', '4', '16', '10'] },
  { q: 'Which company makes the iPhone?', a: ['Apple', 'Samsung', 'Google', 'Nokia'] },
  { q: 'How many hours are in a week?', a: ['168', '144', '172', '160'] },
  {
    q: 'Which colour do you get by mixing blue and yellow?',
    a: ['Green', 'Purple', 'Orange', 'Brown'],
  },
  { q: 'How many days are in a leap year?', a: ['366', '365', '364', '367'] },
  { q: 'Which month has the fewest days?', a: ['February', 'April', 'June', 'November'] },
  { q: 'What do you call a baby cat?', a: ['Kitten', 'Cub', 'Pup', 'Calf'] },
  { q: 'Which instrument has 88 keys?', a: ['Piano', 'Guitar', 'Violin', 'Flute'] },
];
