import { lazy, Suspense, useState } from 'react';
import { ScrollView, View } from 'react-native';

import app from '../../../app.json';
import { useInstall } from '../../install';
import type { AboutRoute } from '../../route.types';
import { openTour } from '../../tour/tour';
import { Button } from '../../ui/Button';
import { MenuGroup, MenuRow } from '../../ui/Menu';
import { Heading, Text } from '../../ui/Text';
import { inset, screenContent, space } from '../../ui/tokens';
import { useShareApp } from './shareApp';
import { SupportSection } from './SupportSection';

const LicencesSheet = lazy(() => import('./LicencesSheet'));

export function AboutScreen({ go }: { go: (route: AboutRoute) => void }) {
  const { share, sheet } = useShareApp();
  const install = useInstall();
  const [licences, setLicences] = useState(false);
  const opens = (route: AboutRoute) => ({ href: `#${route}`, onPress: () => go(route) });
  return (
    <ScrollView contentContainerStyle={screenContent}>
      <View style={{ gap: space.m, paddingHorizontal: inset }}>
        <Heading>About Rx Builder</Heading>
        <Text tone="inkMuted">Prescriptions and lab requests from the FDA Philippines drug list.</Text>
        <Text variant="strong">Important: for licensed prescribers. Patients, ask a doctor first.</Text>
      </View>
      <Button title="Share Rx Builder" icon="share" size="large" onPress={share} />
      {sheet}
      <SupportSection />
      <MenuGroup title="Help">
        <MenuRow title="How to use" subtitle="Search, prescribe, speak and print" {...opens('about-help')} />
        <MenuRow title="Take the short tour" subtitle="The app, step by step" onPress={openTour} />
        {install && <MenuRow title="Install on this device" subtitle="Open it from the home screen" {...opens('about-install')} />}
      </MenuGroup>
      <MenuGroup title="Connect">
        <MenuRow title="Health record" subtitle="Your clinic’s system, or a demo" {...opens('about-record')} />
      </MenuGroup>
      <MenuGroup title="Information">
        <MenuRow title="Sources" subtitle="Drug list, GAMOT, prices and lab tests" {...opens('about-sources')} />
        <MenuRow title="Privacy" subtitle="What stays on this device" {...opens('about-privacy')} />
        <MenuRow title="Limits" subtitle="What the app does not check" {...opens('about-limits')} />
      </MenuGroup>
      <MenuGroup title="App">
        <MenuRow title="This app" subtitle="Who makes it, source code and support" {...opens('about-app')} />
        <MenuRow title="Licences" subtitle="Open source software and data" onPress={() => setLicences(true)} />
      </MenuGroup>
      <Text variant="small" tone="inkFaint" style={{ textAlign: 'center' }}>
        Version {app.expo.version}
      </Text>
      {licences && (
        <Suspense fallback={null}>
          <LicencesSheet onClose={() => setLicences(false)} />
        </Suspense>
      )}
    </ScrollView>
  );
}
