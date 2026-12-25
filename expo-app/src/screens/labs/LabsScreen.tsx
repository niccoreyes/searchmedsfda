import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import { usePrintCommand } from '../../rx-page/printCommand';
import { screenContent } from '../../ui/tokens';
import { CopiedNotes } from '../rx/CopiedNotes';
import { DraftNotice } from '../rx/DraftNotice';
import { KeepingNote } from '../rx/KeepingNote';
import { NotesSection } from '../rx/NotesSection';
import { PatientSection } from '../rx/PatientSection';
import { PrescriberSection } from '../rx/PrescriberSection';
import { RxActions } from '../rx/RxActions';
import { RxHeader } from '../rx/RxHeader';
import { SignatureSection } from '../rx/SignatureSection';
import { FormsAway } from '../unlock/unlock';
import { TestsSection } from './TestsSection';

interface LabsScreenProps {
  onPreview: () => void;
  onSaved: () => void;
  /** Opens the list of tests, where it does not stand beside the form. */
  onBrowse?: (() => void) | undefined;
}

/** The lab request. It shares the patient, the prescriber and the signature with the prescription. */
export function LabsScreen({ onPreview, onSaved, onBrowse }: LabsScreenProps) {
  const id = useForm((rx) => rx.id);
  usePrintCommand('labs');
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={screenContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <RxHeader kind="labs" onSaved={onSaved} />
        <DraftNotice />
        <FormsAway />
        <PrescriberSection />
        <PatientSection />
        <CopiedNotes name="testNotes" />
        <TestsSection key={id} onBrowse={onBrowse} />
        <SignatureSection />
        <NotesSection name="testNotes" placeholder="Impression, when to come back with the results" />
        <KeepingNote />
      </ScrollView>
      <RxActions onPreview={onPreview} />
    </View>
  );
}
