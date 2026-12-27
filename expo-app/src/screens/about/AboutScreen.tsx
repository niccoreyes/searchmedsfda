import { lazy, Suspense, useState } from 'react';
import { ScrollView } from 'react-native';

import app from '../../../app.json';
import { useDrugList } from '../../drugs/list';
import type { DrugListInfo } from '../../drugs/client.types';
import { useGamotList } from '../../market/list';
import { checkForUpdate } from '../../lifecycle';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { Heading, Text } from '../../ui/Text';
import { screenContent } from '../../ui/tokens';
import { RecordSection } from '../record/record';
import { openTour } from '../../tour/tour';
import { InstallSection } from './InstallSection';
import { listDate } from './listDate';
import { SITE, SOURCE } from './policy';
import { CHECKED_WHERE, PRIVACY } from './privacy';
import { useShareApp } from './shareApp';
import { SupportSection } from './SupportSection';
import { TextLink } from './TextLink';

const PolicySheet = lazy(() => import('./PolicySheet'));
const LicencesSheet = lazy(() => import('./LicencesSheet'));

export function AboutScreen() {
  const { info } = useDrugList();
  const gamot = useGamotList();
  const { share, sheet } = useShareApp();
  const [licences, setLicences] = useState(false);
  const [policy, setPolicy] = useState(false);
  return (
    <ScrollView contentContainerStyle={screenContent}>
      <Heading>About Rx Builder</Heading>
      <Text tone="inkMuted">
        Search the drugs registered with the Philippine FDA and write prescriptions and lab requests you can print, send or save as a picture or PDF.
      </Text>
      <Text variant="strong">For licensed prescribers. If you are a patient, ask a doctor before you decide on a medicine or a test.</Text>
      <Button title="Share Rx Builder" icon="share" size="large" onPress={share} />
      {sheet}
      <SupportSection />
      <Section title="How to use">
        <Text>1. In Medicines, type part of a generic or brand name and add the medicine. “amlo exfo” finds amlodipine sold as Exforge. Tap a medicine for its details and prices.</Text>
        <Text>
          2. In Rx, fill in the patient, the quantity and the directions, and sign. Under an empty Sig, chips build the directions
          part by part. They are common wording for the form, not advice on the dose. While saved patients are unlocked, your own
          earlier directions for the same medicine, strength and form come first.
        </Text>
        <Text>
          Shorthand such as “1 tab bid pc” gets a chip with the full words. Where it can mean two things, such as OD, the app asks, or
          leaves it as typed. Other abbreviations, such as RA after “for”, are only looked up: you pick the meaning. Read the
          directions before you sign.
        </Text>
        <Text>3. Or tap the microphone in Rx and say the medicines one after another.</Text>
        <Text>4. In Labs, type the tests as you write them, one by one or as a list with commas. The patient, your details and the signature are shared with Rx. Open a line to change its name or instructions.</Text>
        <Text>5. View the page, then print, send or save it. What is still missing is listed first.</Text>
        <Button title="Take the short tour" onPress={openTour} />
      </Section>
      <Section title="Drug list">
        <Text>{listText(info)}</Text>
        <Text>
          The app comes with a copy of the list, so it can be searched without a connection once the app has been opened. When
          online, it asks a FHIR terminology server whether a newer one exists. The server runs Ontoserver on FHIRLab, from the
          SSCP project (Strengthening Standards Capability Project) for digital health standards in Southeast Asia and the
          Pacific.
        </Text>
        <TextLink title="FDA Philippines verification portal" url="https://verification.fda.gov.ph/" />
        <TextLink title="The list on the terminology server" url="https://tx.fhirlab.net/fhir/CodeSystem/TestPHFDACPRCS" />
      </Section>
      {gamot && (
        <Section title="PhilHealth YAKAP GAMOT">
          <Text>
            {`A medicine marked GAMOT is on the list in effect today: ${gamot.title}, in effect since ${listDate(gamot.from.replaceAll('-', '.'))}, with ${gamot.count} preparations.`}
          </Text>
          <Text>
            The mark means that the generic name, strength and form are the same as those printed there, even where the FDA entry
            spells them differently. It is left out whenever the two cannot be matched for certain, so a medicine without it can
            still be covered.
          </Text>
          <Text>
            It does not mean that a patient will get this brand or pack. PhilHealth pays a fixed fee for each preparation, up to a
            yearly limit, through accredited GAMOT facilities and with a prescription from an authorised physician. Pack sizes are not
            compared. Ask the facility or PhilHealth. This app is not connected with PhilHealth.
          </Text>
          <TextLink title="PhilHealth circulars" url="https://www.philhealth.gov.ph/circulars/" />
        </Section>
      )}
      <Section title="Prices">
        <Text>
          Prices were read on 25 December 2026 from the public pages of MedExpress, South Star Drug, The Generics Pharmacy and RiteMED.
          The highest prices set by the government are from Executive Orders 104 and 155. Prices change: ask the pharmacy. This app is
          not connected with any of them.
        </Text>
      </Section>
      <Section title="Lab tests">
        <Text>
          The tests and packages follow the names used by Hi-Precision Diagnostics, read on 25 December 2026. The preparation is a
          summary of the test guidelines of Health Online. All of it is in the app, which opens no page of
          theirs. Each laboratory can have its own rules, and packages change. This app is not connected with either of them.
        </Text>
        <Text>
          Tests carry a LOINC code, version 2.83, where one fits. This material contains content from LOINC (http://loinc.org).
          LOINC is copyright © Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) Committee
          and is available at no cost under the license at http://loinc.org/license. LOINC® is a registered United States trademark
          of Regenstrief Institute, Inc.
        </Text>
      </Section>
      <Section title="Abbreviations">
        <Text>
          The meanings to pick from come from two published lists, changed here: put together, shortened and put in order. They are the
          table LRABR of the SPECIALIST Lexicon, 2026 release, from the SPECIALIST NLP Tools, a product of the United States Government
          (National Library of Medicine), and the Medical Abbreviation and Acronym Meta-Inventory 1.0.0 of Columbia University, CC BY 4.0.
          Neither of them endorses this app.
        </Text>
        <TextLink title="Terms of the SPECIALIST NLP Tools" url="https://lhncbc.nlm.nih.gov/LSG/Docs/termsAndConditions.html" />
        <TextLink title="The Meta-Inventory" url="https://github.com/lisavirginia/clinical-abbreviations" />
        <TextLink title="CC BY 4.0" url="https://creativecommons.org/licenses/by/4.0/" />
      </Section>
      <Section title="FHIR, FHIRLab and SNOMED CT">
        <Text>
          Rx Builder shows what open standards for health data can do in a small app. It uses FHIR terminology services from the
          FHIRLab server in two places. The FDA drug list is kept there as a FHIR code system, so the app can ask whether there is a
          newer version and get it. When you add medicines by voice, the names are checked against the substances in SNOMED CT{CHECKED_WHERE}.
        </Text>
        <Text>
          Both need a connection. Without one, or when the server is down, the app goes on with the list that it has, and tells you
          that spoken names were not checked. Shorthand in Sig does not use the server or SNOMED CT.
        </Text>
        <Text>
          No SNOMED CT content comes with the app. SNOMED CT® is a registered trademark of SNOMED International. This app is not
          connected with, or endorsed by, SNOMED International, FHIRLab or HL7. FHIR® is a registered trademark of Health Level Seven
          International.
        </Text>
        <TextLink title="FHIRLab" url="https://fhirlab.net" />
        <TextLink title="SNOMED International" url="https://www.snomed.org" />
        <TextLink title="FHIR terminology services" url="https://hl7.org/fhir/terminology-service.html" />
      </Section>
      <Section title="Limits">
        <Text>
          The list can be out of date, incomplete or wrong. Check a medicine’s registration with the FDA when it matters. The app
          does not check doses, allergies or interactions. The prescriber is responsible for what is printed.
        </Text>
      </Section>
      <Section title="Privacy">
        <Text>Patients, prescriptions and lab requests stay on this device until you print, send or save a page, or send them to a health record you connected to. Before anything goes to a health record, the app shows where it goes, for whom and what, and waits for your tap.</Text>
        <Text>Shorthand in Sig is spelled out inside the app, without a server.</Text>
        <Text>
          The demo record is on a public test server that anyone can read. It has a form of its own and only sends for its made-up patient.
          Saved patients and your own form cannot be sent there. The pages of that server count visits with Google Analytics.
        </Text>
        {PRIVACY.map((text) => (
          <Text key={text}>{text}</Text>
        ))}
        <Button title="Privacy policy" onPress={() => setPolicy(true)} />
      </Section>
      <RecordSection />
      <InstallSection />
      <Section title="This app">
        <Text>Version {app.expo.version}. Developed by Thomas Reyes.</Text>
        <Text>Open source under the GNU Affero General Public License, version 3. Medicine, price and laboratory data keep the terms of their sources.</Text>
        <TextLink title="Source code" url={SOURCE} />
        <TextLink title="Support" url={`${SITE}/support`} />
        <Button title="Licences" onPress={() => setLicences(true)} />
        {checkForUpdate && <UpdateCheckRow />}
      </Section>
      {policy && (
        <Suspense fallback={null}>
          <PolicySheet onClose={() => setPolicy(false)} />
        </Suspense>
      )}
      {licences && (
        <Suspense fallback={null}>
          <LicencesSheet onClose={() => setLicences(false)} />
        </Suspense>
      )}
    </ScrollView>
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
      <Text role="status" aria-live="polite" variant="small" tone="inkMuted">
        {answer}
      </Text>
    </>
  );
}
