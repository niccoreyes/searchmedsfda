import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Heading, Text } from '../../ui/Text';
import { LICENCES } from './licences.generated';

/** The full licence texts, one at a time. They are in the app, so they need no connection. */
export default function LicencesSheet({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState<number>();
  const shown = open === undefined ? undefined : LICENCES[open];
  return (
    <Sheet visible title="Licences" icon="page" part={open ?? 'list'} onClose={onClose}>
      {shown ? (
        <>
          <Button title="All licences" icon="back" onPress={() => setOpen(undefined)} />
          <Heading>{shown[0]}</Heading>
          {shown[1].map((paragraph, index) => (
            <Text key={index} variant="small">
              {paragraph}
            </Text>
          ))}
        </>
      ) : (
        LICENCES.map(([title], index) => <Button key={title} title={title} onPress={() => setOpen(index)} />)
      )}
    </Sheet>
  );
}
