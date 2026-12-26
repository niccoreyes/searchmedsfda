import { useState } from 'react';
import { Platform } from 'react-native';

import { serverAddress, serverName, USUAL_CLIENT_ID } from '../../smart/address';
import { redirectAddress, REGISTER } from '../../smart/platform';
import { connect, recordSheet, type RecordSheet } from '../../smart/connection';
import { Banner } from '../../ui/Banner';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';

/** Asks for the server, or whether to follow a record system that opened the app and is new here. */
export function ConnectSheet({ request }: { request: Extract<RecordSheet, { kind: 'connect' }> }) {
  const { launch, signInAt } = request;
  const [address, setAddress] = useState(request.iss);
  const [clientId, setClientId] = useState(request.clientId || USUAL_CLIENT_ID);
  const [error, setError] = useState('');
  const go = () => {
    const iss = serverAddress(address);
    if (!iss) return setError('Enter the full FHIR address, starting with https://');
    if (clientId.trim()) void connect({ iss, clientId: clientId.trim() }, { launch, signInAt: iss === request.iss ? signInAt : undefined });
  };
  return (
    <Sheet
      visible
      title={launch ? 'Open from this health record?' : 'Connect to a health record'}
      icon="shield"
      onClose={() => recordSheet.set(undefined)}
      done={{ title: 'Continue', onPress: go, disabled: !address.trim() || !clientId.trim() }}
    >
      {request.error && <Banner tone="danger" text={request.error} />}
      {signInAt && (
        <Banner
          tone="warning"
          text={`You would sign in at ${signInAt}, but the patient and your orders would go through ${serverName(request.iss)}. Continue only if both belong to your record system.`}
        />
      )}
      {launch ? (
        <>
          <Text variant="strong" selectable>
            {serverName(request.iss)}
          </Text>
          <Text>It opened Rx Builder for the first time on this device. Continue only if this is your own record system.</Text>
        </>
      ) : (
        <>
          <Text>You sign in on the server’s own page and choose a patient there. Rx Builder never sees your password.</Text>
          {Platform.OS === 'android' && <Text>Your browser can stay signed in there. If others use this phone, sign out in the browser when you are done.</Text>}
          <TextField
            id="record-address"
            label="FHIR server address"
            value={address}
            onChangeText={(text) => {
              setAddress(text);
              setError('');
            }}
            {...(error && { error })}
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            enterKeyHint="go"
            onSubmitEditing={go}
            placeholder="https://"
          />
        </>
      )}
      <TextField
        id="record-client"
        label="Client ID"
        hint="From whoever runs the record system. It is not a password."
        value={clientId}
        onChangeText={setClientId}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        enterKeyHint="go"
        onSubmitEditing={go}
      />
      <Text variant="small" tone="inkMuted" selectable>
        The record system must know Rx Builder first: a public client with PKCE, {REGISTER} {redirectAddress()}
      </Text>
    </Sheet>
  );
}
