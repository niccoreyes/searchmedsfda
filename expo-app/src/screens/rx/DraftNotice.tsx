import { useEffect } from 'react';
import { View } from 'react-native';

import { draftTrouble, keepThisTab, takeOtherTab } from '../../form';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { space } from '../../ui/tokens';

/** Says when what is on screen is not being kept, and lets the doctor settle two open tabs. */
export function DraftNotice() {
  const trouble = draftTrouble.use((value) => value);

  useEffect(() => {
    if (trouble === 'other tab') showSnackbar({ text: 'The prescription was changed in another tab.', tone: 'danger' });
  }, [trouble]);

  if (!trouble) return null;
  if (trouble === 'failed') {
    return <Banner tone="danger" text="This form is not being kept: browser or device storage is full or blocked." />;
  }
  const takeOther = async () => {
    const bringBack = await takeOtherTab();
    showSnackbar({ text: 'Showing what the other tab kept.', action: { title: 'Undo', onPress: bringBack } });
  };
  return (
    <Banner
      tone="warning"
      text="Another tab changed the unfinished prescription. Changes made here are not kept until you choose."
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button size="small" title="Use the other tab’s" onPress={takeOther} />
          <Button size="small" title="Keep this one" onPress={keepThisTab} />
        </View>
      }
    />
  );
}
