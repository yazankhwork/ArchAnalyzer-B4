import { useState } from 'react';
import { Badge, Button, ButtonLink, Card, ConfirmDialog, DataTable, Dialog, DialogActions, EmptyState, ErrorState, LoadingState, MetricCard, Notice, PageHeader, PasswordField, SelectField, TextAreaField, TextField } from '../shared/components/index.ts';

/** Every shared component with an example. Only in the development server: #/components */
export function ComponentGallery() {
  const [text, setText] = useState('');
  const [choice, setChoice] = useState<'a' | 'b'>('a');
  const [open, setOpen] = useState<'dialog' | 'confirm' | null>(null);
  const close = () => setOpen(null);
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <PageHeader title="Components" subtitle="Import them from shared/components/index.ts" actions={<Button>Page action</Button>} />
      <Card title="Button and ButtonLink">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary">Primary</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button>
          <Button size="sm">Small</Button><Button disabled>Disabled</Button><Button busy busyLabel="Saving…">Save</Button><ButtonLink to="/projects">Link</ButtonLink>
        </div>
      </Card>
      <Card title="Fields">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="TextField" hint="A hint" value={text} onChange={setText} />
          <TextField label="With an error" error="Enter a name." value={text} onChange={setText} />
          <PasswordField label="PasswordField" value={text} onChange={setText} />
          <SelectField label="SelectField" value={choice} onChange={setChoice} options={[{ value: 'a', label: 'First' }, { value: 'b', label: 'Second' }]} />
          <TextAreaField label="TextAreaField" value={text} onChange={setText} />
        </div>
      </Card>
      <Card title="Dialog and ConfirmDialog">
        <div className="flex gap-2"><Button onClick={() => setOpen('dialog')}>Open dialog</Button><Button onClick={() => setOpen('confirm')}>Open question</Button></div>
        {open === 'dialog' && <Dialog title="Dialog" onClose={close}><p>Content</p><DialogActions><Button onClick={close}>Close</Button></DialogActions></Dialog>}
        {open === 'confirm' && <ConfirmDialog title="Delete it?" confirmLabel="Delete" busyLabel="Deleting…" onConfirm={async () => close()} onClose={close}>This cannot be undone.</ConfirmDialog>}
      </Card>
      <Card title="Notice and Badge">
        {(['info', 'success', 'warn', 'error', 'example'] as const).map((tone) => <Notice key={tone} tone={tone} title={tone}>A short message.</Notice>)}
        <p><Badge>Badge</Badge></p>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard label="MetricCard" value="2.5"><p>3 of 5 values used</p></MetricCard>
        <MetricCard label="Without a value" value="No value" missing><p>Division by zero</p></MetricCard>
      </div>
      <Card title="DataTable">
        <DataTable caption="Example" rows={['One', 'Two']} rowKey={(r) => r} columns={[{ key: 'n', header: 'Name', cell: (r) => r }, { key: 'l', header: 'Letters', align: 'right', cell: (r) => r.length }]} />
      </Card>
      <Card title="LoadingState, EmptyState and ErrorState">
        <LoadingState /><EmptyState title="Nothing here" actions={<Button>Add</Button>}>Say what the user can do.</EmptyState><ErrorState title="It could not be loaded" error={null} onRetry={() => {}} />
      </Card>
    </main>
  );
}
