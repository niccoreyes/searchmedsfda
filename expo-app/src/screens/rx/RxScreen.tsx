import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import { usePrintCommand } from '../../rx-page/printCommand';
import { screenContent } from '../../ui/tokens';
import { FormsAway } from '../unlock/unlock';
import { DraftNotice } from './DraftNotice';
import { KeepingNote } from './KeepingNote';
import { LivePreviewSection } from './LivePreviewSection';
import { MedicinesSection } from './MedicinesSection';
import { NotesSection } from './NotesSection';
import { PatientSection } from './PatientSection';
import { PrescriberSection } from './PrescriberSection';
import { RxActions } from './RxActions';
import { RxHeader } from './RxHeader';
import { SignatureSection } from './SignatureSection';

/** The order of the form. Each part has its own file. */
export function RxScreen({ onPreview, onSaved }: { onPreview: () => void; onSaved: () => void }) {
  const id = useForm((rx) => rx.id);
  usePrintCommand();
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={screenContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <RxHeader onSaved={onSaved} />
        <DraftNotice />
        <FormsAway />
        <PrescriberSection />
        <PatientSection />
        {/* The next patient starts without a trace of the last one's removed medicines. */}
        <MedicinesSection key={id} />
        <LivePreviewSection />
        <SignatureSection />
        <NotesSection />
        <KeepingNote />
      </ScrollView>
      <RxActions onPreview={onPreview} />
    </View>
  );
}
