import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import { usePrintCommand } from '../../rx-page/printCommand';
import { PUT_AWAY } from '../../ui/keyboard';
import { screenContent } from '../../ui/tokens';
import { CopiedNotes } from '../rx/CopiedNotes';
import { DraftNotice } from '../rx/DraftNotice';
import { KeepingNote } from '../rx/KeepingNote';
import { NotesSection } from '../rx/NotesSection';
import { PatientSection } from '../rx/PatientSection';
import { usePlace } from '../rx/place';
import { PrescriberSection } from '../rx/PrescriberSection';
import { RxActions } from '../rx/RxActions';
import { RxHeader } from '../rx/RxHeader';
import { SignatureSection } from '../rx/SignatureSection';
import { RecordBar } from '../record/record';
import { FormsAway } from '../unlock/unlock';
import { TestsSection } from './TestsSection';

interface LabsScreenProps {
  /** The list of tests does not stand beside the form. */
  alone: boolean;
  onPreview: () => void;
  onSaved: () => void;
}

/** The lab request. It shares the patient, the prescriber and the signature with the prescription. */
export function LabsScreen({ alone, onPreview, onSaved }: LabsScreenProps) {
  const id = useForm((rx) => rx.id);
  const { scroll, items } = usePlace('labs', alone);
  usePrintCommand('labs');
  return (
    <View style={{ flex: 1 }}>
      <ScrollView {...scroll} style={{ flex: 1 }} contentContainerStyle={screenContent} keyboardShouldPersistTaps="handled" {...PUT_AWAY} automaticallyAdjustKeyboardInsets>
        <RxHeader kind="labs" alone={alone} onSaved={onSaved} />
        <DraftNotice />
        <RecordBar />
        <FormsAway />
        <PrescriberSection />
        <PatientSection />
        <CopiedNotes name="testNotes" />
        <View {...items}>
          <TestsSection key={id} alone={alone} />
        </View>
        <SignatureSection />
        <NotesSection name="testNotes" placeholder="Impression, when to come back with the results" />
        <KeepingNote />
      </ScrollView>
      <RxActions kind="labs" onPreview={onPreview} />
    </View>
  );
}
