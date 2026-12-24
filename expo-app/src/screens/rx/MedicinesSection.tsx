import { useForm } from '../../form';
import { Section } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { MedicineCard } from './MedicineCard';

export function MedicinesSection() {
  const items = useForm((rx) => rx.items);
  return (
    <Section title="Medicines">
      {items.length === 0 && <EmptyState icon="logo" title="No medicines yet" text="Find a drug in Search and press Add." />}
      {items.map((item, index) => (
        <MedicineCard key={item.key} item={item} index={index} count={items.length} />
      ))}
    </Section>
  );
}
