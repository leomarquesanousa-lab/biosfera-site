'use client';

import { useActionState } from 'react';
import type { ReactNode } from 'react';
import type { SaveState } from '@/app/admin/home-actions';

export function HomeSettingsForm({ action, children, label }: {
  action: (state: SaveState, form: FormData) => Promise<SaveState>;
  children: ReactNode;
  label: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return <form action={submit} className="admin-home-form">
    {children}
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    <button className="button" disabled={pending}>{pending ? 'Salvando…' : label}</button>
  </form>;
}
