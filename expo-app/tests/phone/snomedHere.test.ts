import { snomedHere } from '../../src/voice/snomedHere';

const mockCountry = jest.fn();
jest.mock('expo-modules-core', () => ({ requireNativeModule: () => ({ country: () => mockCountry() }) }));

test('the phone says where it is, and an error counts as unknown', () => {
  mockCountry.mockReturnValue({ region: 'PH', zone: 'Asia/Manila' });
  expect(snomedHere()).toBe(true);
  mockCountry.mockReturnValue({ region: 'VN', zone: 'Asia/Ho_Chi_Minh' });
  expect(snomedHere()).toBe(false);
  mockCountry.mockImplementation(() => {
    throw new Error('no');
  });
  expect(snomedHere()).toBe(false);
});
