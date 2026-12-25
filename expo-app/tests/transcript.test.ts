import { Transcript, type Result } from '../src/voice/transcript';

const final = (words: string): Result => ({ words, final: true });
const live = (words: string): Result => ({ words, final: false });
/** Plays sessions of events, each with all results so far, and gives the phrases. */
function play(sessions: Result[][][], pause = 300) {
  const transcript = new Transcript();
  let now = 0;
  for (const events of sessions) {
    transcript.begin(now);
    for (const results of events) transcript.hear(results, (now += pause));
    transcript.settle();
  }
  return transcript.said.split('\n');
}
const A = 'amoxicillin 500 mg capsule';
const B = 'losartan 50 mg tablet';

describe('what was said is written once', () => {
  for (const [name, sessions, said, pause] of [
    ['as it should be', [[[live('amoxi')], [final(A)], [final(A), live('losartan')], [final(A), final(B)]]], [A, B]],
    ['the same event again and again', [[[final(A)], [final(A)], [final(A)]]], [A]],
    ['the same phrase as a new result', [[[final(A)], [final(A), final(A)], [final(A), final(A), final(A)]]], [A]],
    ['each result longer than the one before', [[[final('amoxi')], [final('amoxi'), final('Amoxicillin 500')], [final('amoxi'), final('Amoxicillin 500'), final(A)]]], [A]],
    ['one result that takes in the next medicine', [[[final(A)], [final(`${A} ${B}`)]]], [`${A} ${B}`]],
    ['a new result that takes in all before it', [[[final(A)], [final(A), final(B)], [final(A), final(B), final(`${A} ${B} once a day`)]]], [A, B, 'once a day']],
    ['a new session with the last words of the old one', [[[final(A)]], [[final(A)]], [[final(A)]]], [A]],
    ['a new session that goes on from the old one', [[[final(A)]], [[live(A)], [final(`${A} ${B}`)]]], [A, B]],
    ['a new session with the last two phrases', [[[final(A), final(B)]], [[final(`${A} ${B}`)]], [[final(A), final(B)]]], [A, B]],
    ['words never called final', [[[live('amoxicillin')], [live(A)]], [[live(B)]]], [A, B]],
    ['a phrase taken back to an earlier state', [[[final(A)], [live('amoxicillin 500')], [final(A)]]], [A]],
    ['empty results', [[[final('')], [final(''), final(A)], [final('')]], [[final(' ')]]], ['']],
    ['said again after a while', [[[final('paracetamol 500 mg')]], [[final('paracetamol 500 mg')]]], ['paracetamol 500 mg', 'paracetamol 500 mg'], 3000],
  ] as [string, Result[][][], string[], number?][]) test(name, () => expect(play(sessions, pause)).toEqual(said));

  test('ten medicines, with every phrase repeated in every way, stay ten', () => {
    const names = ['amoxicillin', 'losartan', 'metformin', 'cetirizine', 'amlodipine', 'salbutamol', 'omeprazole', 'ibuprofen', 'cefalexin', 'atorvastatin'];
    const sessions = names.map((name) => [[live(name)], [final(name)], [final(name), final(`${name} 10 mg`)], [final(name), final(`${name} 10 mg`), final(`${name} 10 mg`)]]);
    expect(play(sessions.flatMap((session) => [session, [session.at(-1)!]]))).toEqual(names.map((name) => `${name} 10 mg`));
  });

  test('tells whether anything new was heard', () => {
    const transcript = new Transcript();
    transcript.begin(0);
    expect(transcript.hear([final('')], 1)).toBe(false);
    expect(transcript.hear([live('amox')], 2)).toBe(true);
    expect(transcript.hear([live('amox')], 3)).toBe(false);
    expect(transcript.live).toBe('amox');
    expect(transcript.said).toBe('');
  });

  test('typing in between keeps its place, and later results do not repeat what came before it', () => {
    const transcript = new Transcript();
    transcript.begin(0);
    transcript.hear([final(A)], 100);
    transcript.type('next cetirizine 10 mg');
    transcript.hear([final(A), final(B)], 9000);
    expect(transcript.said.split('\n')).toEqual([A, 'next cetirizine 10 mg', B]);
  });
});
