import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import { screenContent } from '../../ui/tokens';
import { FormsAway } from '../unlock/unlock';
import { DraftNotice } from './DraftNotice';
import { LivePreviewSection } from './LivePreviewSection';
import { MedicinesSection } from './MedicinesSection';
import { NotesSection } from './NotesSection';
import { PatientSection } from './PatientSection';
import { PrescriberSection } from './PrescriberSection';
import { QuickAddSection } from './QuickAddSection';
import { RxActions } from './RxActions';
import { RxHeader } from './RxHeader';
import { SignatureSection } from './SignatureSection';

/** The order of the form. Each part has its own file. */
export function RxScreen({ onPreview, onSaved }: { onPreview: () => void; onSaved: () => void }) {
  const id = useForm((rx) => rx.id);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={screenContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <RxHeader onSaved={onSaved} />
        <DraftNotice />
        <FormsAway />
        <PrescriberSection />
        <PatientSection />
        <QuickAddSection />
        {/* The next patient starts without a trace of the last one's removed medicines. */}
        <MedicinesSection key={id} />
        <LivePreviewSection />
        <SignatureSection />
        <NotesSection />
      </ScrollView>
      <RxActions onPreview={onPreview} />
    </View>
  );
}
