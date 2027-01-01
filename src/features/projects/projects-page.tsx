import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, ButtonLink, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, LoadingState, PageHeader, SelectField, TextField, TextLink } from '../../shared/components/index.ts';
import { formatDate, plural } from '../../shared/format.ts';
import { useMessages } from '../../shared/hooks/messages.tsx';
import { useServices } from '../../shared/hooks/services.tsx';
import { useResource } from '../../shared/hooks/use-resource.ts';
import { paths } from '../../shared/paths.ts';
import type { Project, ProjectInput } from '../../services/types.ts';
import { ProjectFormDialog } from './project-form-dialog.tsx';
import { selectProjects, SORT_OPTIONS, type ProjectSort } from './project-list.ts';

type OpenDialog = { type: 'create' } | { type: 'edit' | 'delete'; project: Project } | null;

export function ProjectsPage() {
  const { projects } = useServices();
  const { show } = useMessages();
  const navigate = useNavigate();
  const list = useResource('projects', (signal) => projects.list(signal));
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ProjectSort>('updated');
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const close = () => setDialog(null);

  async function create(input: ProjectInput) {
    const project = await projects.create(input);
    show(`Project "${project.name}" was created. Add its source code next.`, { afterNavigation: true });
    await navigate(paths.projectScreen(project.id, 'source'));
  }

  async function edit(project: Project, input: ProjectInput) {
    const saved = await projects.update(project.id, input);
    close();
    show(`Project "${saved.name}" was saved.`);
    list.reload();
  }

  async function remove(project: Project) {
    await projects.remove(project.id);
    close();
    show(`Project "${project.name}" was deleted.`);
    list.reload();
  }

  const newProject = <Button variant="primary" onClick={() => setDialog({ type: 'create' })}>New project</Button>;

  return (
    <div className="space-y-6">
      <PageHeader title="My projects" subtitle="Understand the structure of your existing source code" actions={newProject} />
      {list.status === 'loading' && <LoadingState label="Loading your projects…" />}
      {list.status === 'error' && <ErrorState title="Your projects could not be loaded" error={list.error} onRetry={list.reload} />}
      {list.status === 'ready' && list.data.length === 0 && (
        <EmptyState title="No projects yet" actions={newProject}>Create a project, then add its source code from a ZIP archive or a public GitHub repository.</EmptyState>
      )}
      {list.status === 'ready' && list.data.length > 0 && (
        <ProjectTable all={list.data} {...{ query, sort, setQuery, setSort, setDialog }} />
      )}

      {dialog?.type === 'create' && <ProjectFormDialog onSave={create} onClose={close} />}
      {dialog?.type === 'edit' && <ProjectFormDialog project={dialog.project} onSave={(input) => edit(dialog.project, input)} onClose={close} />}
      {dialog?.type === 'delete' && (
        <ConfirmDialog title="Delete this project?" confirmLabel="Delete project" busyLabel="Deleting…" onConfirm={() => remove(dialog.project)} onClose={close}>
          <p><strong className="break-words text-fg">{dialog.project.name}</strong> and all of its analyses will be deleted. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

interface TableProps {
  all: readonly Project[];
  query: string;
  sort: ProjectSort;
  setQuery: (query: string) => void;
  setSort: (sort: ProjectSort) => void;
  setDialog: (dialog: OpenDialog) => void;
}

function ProjectTable({ all, query, sort, setQuery, setSort, setDialog }: TableProps) {
  const shown = selectProjects(all, { query, sort });
  return (
    <Card>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <TextField label="Search projects" hideLabel type="search" placeholder="Search projects" value={query} onChange={setQuery} />
        <SelectField label="Order of the projects" hideLabel options={SORT_OPTIONS} value={sort} onChange={setSort} />
      </div>
      <p role="status" className="text-sm text-muted">{shown.length === all.length ? plural(all.length, 'project') : `${shown.length} of ${plural(all.length, 'project')}`}</p>
      {shown.length === 0 ? (
        <EmptyState title="No matching projects" actions={<Button onClick={() => setQuery('')}>Clear search</Button>}>No name or description contains this text.</EmptyState>
      ) : (
        <DataTable
          caption="Projects"
          rows={shown}
          rowKey={(p) => p.id}
          columns={[
            {
              key: 'name',
              header: 'Project',
              cell: (p) => (
                <div className="max-w-md min-w-28">
                  <TextLink to={paths.analysis(p.id)} className="break-words">{p.name}</TextLink>
                  {p.description && <p className="mt-0.5 text-xs font-normal break-words text-muted">{p.description}</p>}
                </div>
              ),
            },
            { key: 'updated', header: 'Last changed', hideOnSmallScreens: true, cell: (p) => <span className="whitespace-nowrap text-muted">{formatDate(p.updatedAt)}</span> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              cell: (p) => (
                <div className="flex flex-col items-end gap-1 whitespace-nowrap sm:flex-row sm:justify-end">
                  <ButtonLink size="sm" variant="ghost" to={paths.projectScreen(p.id, 'source')} aria-label={`Source code of ${p.name}`}>Source code</ButtonLink>
                  <Button size="sm" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => setDialog({ type: 'edit', project: p })}>Edit</Button>
                  <Button size="sm" variant="danger" aria-label={`Delete ${p.name}`} onClick={() => setDialog({ type: 'delete', project: p })}>Delete</Button>
                </div>
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}
