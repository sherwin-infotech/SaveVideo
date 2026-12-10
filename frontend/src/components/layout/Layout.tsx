import * as React from 'react';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';

export function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <div
      data-ssr=""
      className="flex min-h-screen flex-col bg-[#070B14] text-slate-100"
    >
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
