import { Share } from 'react-native';

/** The system's share sheet. */
export const shareAddress: ((address: string) => Promise<void>) | undefined = async (address) => {
  await Share.share({ message: address });
};
