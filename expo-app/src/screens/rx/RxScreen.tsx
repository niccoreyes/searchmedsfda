import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import { usePrintCommand } from '../../rx-page/printCommand';
import { PUT_AWAY } from '../../ui/keyboard';
import { screenContent } from '../../ui/tokens';
import { RecordBar } from '../record/record';
import { FormsAway } from '../unlock/unlock';
import { CopiedNotes } from './CopiedNotes';
import { DraftNotice } from './DraftNotice';
import { KeepingNote } from './KeepingNote';
import { LivePreviewSection } from './LivePreviewSection';
import { MedicinesSection } from './MedicinesSection';
import { NotesSection } from './NotesSection';
import { PatientSection } from './PatientSection';
import { PrescriberSection } from './PrescriberSection';
import { RxActions } from './RxActions';
import { usePlace } from './place';
import { RxHeader } from './RxHeader';
import { SignatureSection } from './SignatureSection';

/** The order of the form. Each part has its own file. */
export function RxScreen({ alone, onPreview, onSaved }: { alone: boolean; onPreview: () => void; onSaved: () => void }) {
  const id = useForm((rx) => rx.id);
  const { scroll, items } = usePlace('rx', alone);
  usePrintCommand('rx');
  return (
    <View style={{ flex: 1 }}>
      <ScrollView {...scroll} style={{ flex: 1 }} contentContainerStyle={screenContent} keyboardShouldPersistTaps="handled" {...PUT_AWAY} automaticallyAdjustKeyboardInsets>
        <RxHeader kind="rx" alone={alone} onSaved={onSaved} />
        <DraftNotice />
        <RecordBar />
        <FormsAway />
        <PrescriberSection />
        <PatientSection />
        <CopiedNotes name="notes" />
        {/* The next patient starts without a trace of the last one's removed medicines. */}
        <View {...items}>
          <MedicinesSection key={id} />
        </View>
        <LivePreviewSection />
        <SignatureSection />
        <NotesSection name="notes" placeholder="Advice, follow-up date" />
        <KeepingNote />
      </ScrollView>
      <RxActions kind="rx" onPreview={onPreview} />
    </View>
  );
}
