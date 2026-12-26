import { isCounted, siteOf } from '../src/visits.web';

test('only the plain page of the live app is counted', () => {
  const at = (address: string) => isCounted(new URL(address) as unknown as Location);
  expect(at('https://rxbuilder.vercel.app/#rx')).toBe(true);
  expect(at('https://searchmedsfda.vercel.app/?utm_source=x')).toBe(true);
  expect(at('https://rxbuilder.vercel.app/ehr.html?iss=https://ehr.example/fhir&launch=abc')).toBe(false);
  expect(at('https://rxbuilder.vercel.app/?iss=https://ehr.example/fhir&launch=abc')).toBe(false);
  expect(at('https://rxbuilder.vercel.app/?code=abc&state=def')).toBe(false);
  expect(at('https://rxbuilder.vercel.app/?%63ode=abc')).toBe(false);
  expect(at('https://rxbuilder.vercel.app/?launch')).toBe(false);
  expect(at('https://rxbuilder.vercel.app/?code')).toBe(false);
  expect(at('http://localhost:4220/')).toBe(false);
  expect(at('https://searchmedsfda-git-main-someone.vercel.app/')).toBe(false);
});

test('of the page a visitor came from only the site is kept', () => {
  expect(siteOf('https://l.instagram.com/?u=https%3A%2F%2Frxbuilder&e=abc')).toBe('https://l.instagram.com/');
  expect(siteOf('https://ehr.example/patients/Maria-Santos?id=1#x')).toBe('https://ehr.example/');
  expect(siteOf('android-app://com.facebook.katana/')).toBe('android-app://com.facebook.katana/');
  expect(siteOf('https://someone:secret@ehr.example/')).toBe('');
  expect(siteOf('')).toBe('');
});
