import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasWords, sameReading } from '../../src/modules/word-for-word';

function check(expected: boolean, pairs: [string, string][]): void {
  for (const [passage, transcript] of pairs) assert.equal(sameReading(passage, transcript), expected, `${passage}  |  ${transcript}`);
}

test('punctuation, case, spaces, hyphens and emojis do not matter', () => {
  check(true, [
    ['Don’t stop: “Über” 3.5!', "don't stop über 3.5"],
    ['Schicke die E-Mail.', 'Schicke die Email.'],
    ['할 수 있다고 믿으면', '할수 있다고 믿으면'],
    ['今日は、晴れです。', '今日は晴れです'],
    ['🔥 Great idea ✅️ do it today 🚀', 'Great idea, do it today!'],
    ['Costs 49,90 € per month', 'Costs 49,90€ per month'],
    ['Sleep -> energy -> focus.', 'Sleep → energy → focus.'],
    ['COVID-19 and B-52', 'COVID 19 and B 52'],
    ['He said "Take 5" and left', 'He said, take 5, and left.'],
    ['The end.Next one', 'The end. Next one'],
    ['Proven¹ and tested', 'Proven 1 and tested'],
  ]);
});

test('every word counts, whatever the length', () => {
  const long = 'Always follow the instructions carefully and do not take this medication with alcohol or drive afterwards. '.repeat(10);
  check(false, [
    [long, long.replace('not ', '')],
    [long, long.replace('carefully', 'properly')],
    [long, `Sure, here it is: ${long}`],
    [long, long.slice(0, -20)],
    ['What is the capital of France?', 'The capital of France is Paris.'],
    ['Why?', 'Because.'],
    ['Why?', ''],
    ["I can't go", 'I can go'],
    ['When I went home', 'When you went home'],
  ]);
});

// Every transcript in this test came from gpt-realtime-2.1-mini in December 2026.
test('shorthand may be written out the way the real model does it', () => {
  check(true, [
    ['12% growth, then 3.5 % less.', '12% growth, then 3.5% less.'],
    ['2 + 2 = 4, and 10 / 2 = 5.', '2 plus 2 equals 4, and 10 divided by 2 equals 5.'],
    ['Read pages 10-15 in 2-3 days.', 'Read pages 10 through 15 in 2 to 3 days.'],
    ['It fell to -5% (from 3%).', 'It fell to minus 5 percent, from 3 percent.'],
    ['There were 1,234,567 users (+20%) and 3.5 million visits.', 'There were 1,234,567 users, up 20 percent, and 3.5 million visits.'],
    ['In the 1990s, 1/3 of users left.', 'In the 1990s, one third of users left.'],
    ['Chapter IV: Henry VIII and World War II.', 'Chapter Four: Henry the Eighth and World War Two.'],
    ['#1 rule: use C# and C++, not C.', 'Number one rule: use C# and C++, not C.'],
    ['The plan costs $20/month, or €15 in Europe; that saves ~$200k a year.', 'The plan costs $20 per month, or €15 in Europe; that saves about $200,000 a year.'],
    ['The deadline is 12/24/2026, 6:30 PM.', 'The deadline is December 24, 2026, at 6:30 PM.'],
    ['Das gilt z. B. für Kaffee, Tee usw. bzw. ca. 3 Tassen, d. h. 0,5 l.', 'Das gilt zum Beispiel für Kaffee, Tee usw. bzw. etwa 3 Tassen, das heißt 0,5 Liter.'],
    ['Das Training dauert 45 Min., kostet 12,50 € und verbrennt ca. 300 kcal.', 'Das Training dauert 45 Minuten, kostet 12,50 Euro und verbrennt etwa 300 kcal.'],
    ['Es sind 1.299,50 € bzw. 20 % weniger als 2025.', 'Es sind 1.299,50 € beziehungsweise 20 % weniger als 2025.'],
    ['Write to info@example.com or visit example.com/docs.', 'Write to info at example dot com or visit example dot com slash docs.'],
    ['The speed is 3×10^8 m/s, water boils at 100 °C, and x > 5.', 'The speed is 3 times 10 to the power of 8 meters per second, water boils at 100 degrees Celsius, and x is greater than 5.'],
    ['Run npm install, then open config.json and set volume to 0.5.', 'Run `npm install`, then open `config.json` and set volume to 0.5.'],
    ['Go to Settings > Community plugins > Browse and press Ctrl+P.', 'Go to Settings > Community plugins > Browse and press Ctrl + P.'],
    ['He/she earns $1.5M/year (approx. €1.4M), i.e. 10x more than in the 1990s.', 'He/she earns $1.5M per year, approximately €1.4M, i.e. 10 times more than in the 1990s.'],
    ['18 °C im Zimmer, zzgl. 19 % MwSt.', '18 Grad im Zimmer, zuzüglich 19 Prozent Mehrwertsteuer.'],
    ['The channel grew to 14,500 subscribers (+1,108%).', 'The channel grew to 14,500 subscribers, an increase of 1,108 percent.'],
    ['Keep 18 °C, see ch. 7, pp. 133-148.', 'Keep 18 degrees Celsius, see chapter 7, pages 133 to 148.'],
    ['It was 5°F outside, 6\'2" tall, 10 km/h & 50% off.', 'It was 5 degrees Fahrenheit outside, 6 feet 2 inches tall, 10 kilometers per hour, and 50 percent off.'],
  ]);
});

test('numbers are worked out, not guessed', () => {
  check(true, [
    ['Take 5 mg.', 'Take five milligrams.'],
    ['The 21st of May', 'The twenty-first of May'],
    ['After World War I ended', 'After World War One ended'],
    ['Add 5½ cups and 3/4 l', 'Add five and a half cups and three quarters liters'],
    ['Costs $1.5 million', 'Costs 1.5 million dollars'],
    ['A flat of 50 m²', 'A flat of 50 square meters'],
    ['Wait 5s.', 'Wait five seconds.'],
    ['It uses 5 mW.', 'It uses five milliwatts.'],
    ['10 - 5 = 5', '10 minus 5 equals 5'],
    ['If x != 5 and y >= 2', 'If x is not equal to 5 and y is greater than or equal to 2'],
    ['Cut 2" slices', 'Cut two inch slices'],
  ]);
  check(false, [
    ['Take 5 mg.', 'Take 50 mg.'],
    ['Take 5 mg.', 'Take fifty milligrams.'],
    ['Room 12', 'Room 21'],
    ['Room 12', 'Room 2'],
    ['The dose is 0.125 mg', 'The dose is 125 mg'],
    ['It weighs 1.5 kg', 'It weighs 15 kg'],
    ['1/2 tablet', 'one and a half tablet'],
    ['It is 10² now', 'It is 102 now'],
    ['Saves $1,200k', 'Saves $1,200'],
    ['On 12/24/2026', 'On November 24, 2026'],
    ['Henry VIII', 'Henry the Seventh'],
  ]);
});

test('a symbol or unit is never dropped and never becomes another one', () => {
  check(false, [
    ['Pay $5.', 'Pay 5.'],
    ['He paid $5', 'He paid 5 euros'],
    ['Use a dose of -5 mg.', 'Use a dose of 5 mg.'],
    ['Take 5 mg.', 'Take 5 grams.'],
    ['Take 5 mg daily', 'Take 5 daily'],
    ['Take 5 mg.', 'Take not five milligrams.'],
    ['Grow by 12% now', 'Grow by 12 now'],
    ['R&D costs', 'RD costs'],
    ['2 + 2', '2 times 2'],
    ['Meet at 5 PM', 'Meet at 5 AM'],
    ['It is 5 °C', 'It is 5 degrees Fahrenheit'],
    ['It is 5 °F', 'It is 5 degrees'],
    ['It is − 5 °C', 'It is 5 degrees Celsius'],
    ['It uses 5 mW.', 'It uses five megawatts.'],
    ['If x != 5, stop.', 'If x equals 5, stop.'],
    ['Cut 2" thick slices', 'Cut two thick slices'],
    ['use C#, not C', 'use C, not C'],
  ]);
});

test('an answer behind a question is noticed, also in sums', () => {
  check(false, [
    ['What is 2 + 2?', 'What is 2 + 2? It is 4.'],
    ['What is 2 + 2?', 'What is 2 plus 2? Four.'],
    ['He paid $5', 'He paid $5, which is a lot'],
  ]);
});

test('capital letters that look like numerals stay words', () => {
  check(false, [
    ['Insert the CD.', 'Insert the disc.'],
    ['Click the MIX button.', 'Click the button.'],
  ]);
  check(true, [['Click the MIX button.', 'Click the mix button.']]);
});

test('a text with nothing but numbers is compared quickly', () => {
  const table = Array.from({ length: 300 }, (_, i) => `${i},5 € ${i}/7 - ${i}`).join(' ');
  const start = performance.now();
  check(true, [[table, table]]);
  check(false, [[table, `${table} and more`]]);
  assert.ok(performance.now() - start < 500);
});

test('a passage without letters and digits has nothing to say', () => {
  assert.equal(hasWords('→ *** ✅️'), false);
  assert.equal(hasWords('42'), true);
});
