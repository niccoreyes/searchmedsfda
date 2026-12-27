import { Fragment } from 'react';

import { Sheet } from '../../ui/Sheet';
import { Heading, Text } from '../../ui/Text';
import { CONTACT, EFFECTIVE, POLICY, SITE } from './policy';
import { TextLink } from './TextLink';

/** The whole policy is in the app, so it opens without a connection. */
export default function PolicySheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet visible title="Privacy policy" icon="page" onClose={onClose}>
      <Text tone="inkMuted">{`Effective: ${EFFECTIVE} · Contact: ${CONTACT.name}, ${CONTACT.email}`}</Text>
      {POLICY.map(([title, parts]) => (
        <Fragment key={title ?? ''}>
          {title && <Heading level={3}>{title}</Heading>}
          {parts.map((part) =>
            typeof part === 'string' ? (
              <Text key={part}>{part}</Text>
            ) : (
              <Text key={part.when}>
                <Text variant="strong">{part.when}. </Text>
                {`${part.what}. To: ${part.to}.`}
              </Text>
            ),
          )}
        </Fragment>
      ))}
      <TextLink title="This policy on the website" url={`${SITE}/privacy`} />
    </Sheet>
  );
}
