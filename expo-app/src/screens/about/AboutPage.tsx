import { lazy, Suspense, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import app from '../../../app.json';
import { useDrugList } from '../../drugs/list';
import type { DrugListInfo } from '../../drugs/client.types';
import { useGamotList } from '../../market/list';
import { checkForUpdate } from '../../lifecycle';
import type { AboutRoute } from '../../route.types';
import { BackHeader } from '../../ui/BackHeader';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { Text } from '../../ui/Text';
import { inset, screenContent, space } from '../../ui/tokens';
import { RecordSection } from '../record/record';
import { InstallSection } from './InstallSection';
import { listDate } from './listDate';
import { SITE, SOURCE } from './policy';
import { CHECKED_WHERE, PRIVACY } from './privacy';
import { TextLink } from './TextLink';

const PolicySheet = lazy(() => import('./PolicySheet'));

type Page = Exclude<AboutRoute, 'about'>;

const PAGES: Record<Page, [title: string, Content: () => ReactNode]> = {
  'about-help': ['How to use', HowTo],
  'about-record': ['Health record', () => <RecordSection untitled />],
  'about-install': ['Install on this device', () => <InstallSection untitled />],
  'about-sources': ['Sources', Sources],
  'about-privacy': ['Privacy', Privacy],
  'about-limits': ['Limits', Limits],
  'about-app': ['This app', ThisApp],
};

/** A screen opened from a row of About. */
export function AboutPage({ route, onBack }: { route: Page; onBack: () => void }) {
  const [title, Content] = PAGES[route];
  return (
    <ScrollView contentContainerStyle={screenContent}>
      <BackHeader title={title} back="About" onBack={onBack} />
      <Content />
    </ScrollView>
  );
}

function HowTo() {
  const steps = [
    'Medicines: type a name and add it. “amlo exfo” finds amlodipine as Exforge.',
    'Rx: fill in the patient and directions, then sign. Or say the medicines with the microphone.',
    'Labs: type tests one by one, or a list with commas.',
    'View the page, then print, send or save it.',
  ];
  return (
    <View style={{ gap: space.m, paddingHorizontal: inset }}>
      {steps.map((step, i) => (
        <Text key={step}>{`${i + 1}. ${step}`}</Text>
      ))}
      <Text variant="strong">Important: read the directions before you sign. Shorthand chips are wording, not dose advice.</Text>
    </View>
  );
}

function Sources() {
  const { info } = useDrugList();
  const gamot = useGamotList();
  return (
    <>
      <Section words title="Drug list">
        <Text>{listText(info)}</Text>
        <Text>The list comes with the app, so search works offline. When online, the app asks the website of Rx Builder for a newer one. Other health apps can use the same list there, as a FHIR terminology service.</Text>
        <TextLink title="FDA Philippines verification portal" url="https://verification.fda.gov.ph/" />
        <TextLink title="The list for other health apps" url="https://github.com/niccoreyes/searchmedsfda/blob/main/expo-app/terminology/README.md" />
      </Section>
      {gamot && (
        <Section words title="PhilHealth YAKAP GAMOT">
          <Text>
            {`A medicine marked GAMOT is on the list in effect today: ${gamot.title}, in effect since ${listDate(gamot.from.replaceAll('-', '.'))}, with ${gamot.count} preparations.`}
          </Text>
          <Text>It means the generic name, strength and form match that list. A medicine without it may still be covered.</Text>
          <Text variant="strong">It does not promise a brand or pack. Ask the facility or PhilHealth. This app is not connected with PhilHealth.</Text>
          <TextLink title="PhilHealth circulars" url="https://www.philhealth.gov.ph/circulars/" />
        </Section>
      )}
      <Section words title="Prices">
        <Text>Read on 25 December 2026 from MedExpress, South Star Drug, The Generics Pharmacy and RiteMED. Government price ceilings are from Executive Orders 104 and 155. Prices change: ask the pharmacy. This app is not connected with any of them.</Text>
      </Section>
      <Section words title="Lab tests">
        <Text>Test names follow Hi-Precision Diagnostics, read on 25 December 2026. Preparation notes sum up Health Online’s guidelines. Laboratories differ. This app is not connected with either.</Text>
        <Text>
          Tests carry a LOINC code, version 2.83, where one fits. This material contains content from LOINC (http://loinc.org).
          LOINC is copyright © Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) Committee
          and is available at no cost under the license at http://loinc.org/license. LOINC® is a registered United States trademark
          of Regenstrief Institute, Inc.
        </Text>
      </Section>
      <Section words title="Abbreviations">
        <Text>Adapted from LRABR, SPECIALIST Lexicon 2026 (U.S. National Library of Medicine), and the Medical Abbreviation and Acronym Meta-Inventory 1.0.0 (Columbia University, CC BY 4.0). Neither endorses this app.</Text>
        <TextLink title="Terms of the SPECIALIST NLP Tools" url="https://lhncbc.nlm.nih.gov/LSG/Docs/termsAndConditions.html" />
        <TextLink title="The Meta-Inventory" url="https://github.com/lisavirginia/clinical-abbreviations" />
        <TextLink title="CC BY 4.0" url="https://creativecommons.org/licenses/by/4.0/" />
      </Section>
      <Section words title="FHIR, FHIRLab and SNOMED CT">
        <Text>When you add medicines by voice, the server of FHIRLab checks the names against SNOMED CT{CHECKED_WHERE}. It is from the SSCP project for digital health standards in Southeast Asia and the Pacific. When it is down, the names are checked on the Ontoserver of CSIRO, the national science agency of Australia.</Text>
        <Text>Offline, the app uses its own list and says that spoken names were not checked.</Text>
        <Text>
          No SNOMED CT content comes with the app. SNOMED CT® is a registered trademark of SNOMED International. This app is not
          connected with, or endorsed by, SNOMED International, FHIRLab, CSIRO or HL7. FHIR® is a registered trademark of Health Level Seven
          International.
        </Text>
        <TextLink title="FHIRLab" url="https://fhirlab.net" />
        <TextLink title="Ontoserver" url="https://ontoserver.csiro.au" />
        <TextLink title="SNOMED International" url="https://www.snomed.org" />
        <TextLink title="FHIR terminology services" url="https://hl7.org/fhir/terminology-service.html" />
      </Section>
    </>
  );
}

function Limits() {
  return (
      <View style={{ gap: space.m, paddingHorizontal: inset }}>
        <Text variant="strong">Important: the app does not check doses, allergies or interactions. You are responsible for what is printed.</Text>
        <Text>The drug list can be out of date or wrong. Check a registration with the FDA when it matters.</Text>
      </View>
  );
}

function Privacy() {
  const [policy, setPolicy] = useState(false);
  return (
    <>
      <View style={{ gap: space.m, paddingHorizontal: inset }}>
        <Text>Patients, prescriptions and lab requests stay on this device until you print, send or save a page, or send them to a health record you connected to. Before anything goes to a health record, the app shows where it goes, for whom and what, and waits for your tap.</Text>
        <Text>Shorthand in Sig is spelled out inside the app, without a server.</Text>
        <Text>
          The demo record is on a public test server that anyone can read. It has a form of its own and only sends for its made-up patient.
          Saved patients and your own form cannot be sent there. The pages of that server count visits with Google Analytics.
        </Text>
        {PRIVACY.map((text) => (
          <Text key={text}>{text}</Text>
        ))}
      </View>
      <Button title="Privacy policy" onPress={() => setPolicy(true)} />
      {policy && (
        <Suspense fallback={null}>
          <PolicySheet onClose={() => setPolicy(false)} />
        </Suspense>
      )}
    </>
  );
}

function ThisApp() {
  return (
    <>
      <View style={{ gap: space.m, paddingHorizontal: inset }}>
        <Text>Version {app.expo.version}. Developed by Thomas Reyes.</Text>
        <Text>Open source under the GNU Affero General Public License, version 3. Medicine, price and laboratory data keep the terms of their sources.</Text>
        <TextLink title="Source code" url={SOURCE} />
        <TextLink title="Support" url={`${SITE}/support`} />
      </View>
      {checkForUpdate && <UpdateCheckRow />}
    </>
  );
}

function listText(info: DrugListInfo | undefined) {
  if (!info) return 'Loading…';
  const count = `${info.count.toLocaleString()} ${info.count === 1 ? 'drug' : 'drugs'}`;
  if (info.source === 'file') return `${count} from your file ${info.name}.`;
  const date = listDate(info.version);
  return `${count} from the FDA Philippines drug products database, list ${info.version}${date ? ` of ${date}` : ''}.`;
}

const ANSWERS = {
  ready: 'A new version is ready. Use Reload at the top.',
  current: 'You have the newest version.',
  failed: 'Could not check. Try again when you are online.',
};

function UpdateCheckRow() {
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        title="Check for updates"
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          setAnswer('Checking…');
          setAnswer(ANSWERS[await checkForUpdate!()]);
          setBusy(false);
        }}
      />
      <Text role="status" aria-live="polite" variant="small" tone="inkMuted" style={{ paddingHorizontal: inset }}>
        {answer}
      </Text>
    </>
  );
}
