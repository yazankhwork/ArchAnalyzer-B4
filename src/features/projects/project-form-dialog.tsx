import { Button, Dialog, DialogActions, Notice, TextAreaField, TextField } from '../../shared/components/index.ts';
import { useForm } from '../../shared/hooks/use-form.ts';
import type { Project, ProjectInput } from '../../services/types.ts';

/** The same limits as the server. */
const NAME_MAX = 60;
const DESCRIPTION_MAX = 200;

interface Props {
  /** The project to edit. Without it, the dialog creates a new one. */
  project?: Project;
  onSave: (input: ProjectInput) => Promise<void>;
  onClose: () => void;
}

export function ProjectFormDialog({ project, onSave, onClose }: Props) {
  const form = useForm({
    initial: { name: project?.name ?? '', description: project?.description ?? '' },
    validate: ({ name, description }) => ({
      ...(name.trim() === '' && { name: 'Enter a name for the project.' }),
      ...(name.trim().length > NAME_MAX && { name: `The name can have at most ${NAME_MAX} characters.` }),
      ...(description.length > DESCRIPTION_MAX && { description: `The description can have at most ${DESCRIPTION_MAX} characters. It has ${description.length}.` }),
    }),
    submit: ({ name, description }) => onSave({ name: name.trim(), description: description.trim() }),
    fieldErrors: (error) => (error.status === 409 ? { name: 'You already have a project with this name.' } : {}),
  });

  return (
    <Dialog title={project ? 'Edit project' : 'New project'} onClose={onClose}>
      <form {...form.formProps} className="space-y-4" aria-label={project ? 'Edit project' : 'New project'}>
        <TextField label="Name" autoComplete="off" autoFocus {...form.field('name')} />
        <TextAreaField label="Description (optional)" {...form.field('description')} />
        {form.formError && <Notice tone="error">{form.formError}</Notice>}
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={form.busy} busyLabel="Saving…">{project ? 'Save' : 'Create project'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
