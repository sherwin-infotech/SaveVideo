import * as React from 'react';
import { Accordion } from '@/components/ui/Accordion';
import { HOME_FAQS, type FaqEntry } from '@/lib/site';

export function FaqSection({ items = HOME_FAQS }: { items?: FaqEntry[] }): React.ReactElement {
  return (
    <section id="faq" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <div className="mb-10 text-center">
        <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
          FAQ
        </span>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Frequently Asked Questions
        </h2>
      </div>
      <Accordion items={items} />
    </section>
  );
}
