/**
 * Dashboard dialogs: the three ways to begin a project, rename and delete.
 * Each dialog validates its form and hands clean values to a callback; the
 * controller (index.js) talks to the repository.
 */
import { el, render } from '../../shared/components/dom.js';
import { field, notice, setFieldErrors, textArea, textInput } from '../../shared/components/ui.js';
import { confirmDialog, formDialog } from '../../shared/components/dialog.js';
import { collectErrors, LIMITS, validateProjectName } from '../../shared/utils/validation.js';
import { describeFiles } from './project-list.js';

const SOURCE_ACCEPT = '.js,.mjs,.cjs,.jsx,.ts,.tsx,.java,.py,.cs,.zip';
const DIAGRAM_ACCEPT = 'image/*,.svg,.pdf,.drawio,.xml,.json';
const MAX_LISTED_FILES = 6;

function nameField(id, value = '') {
  return field({
    label: 'Project name',
    id,
    name: 'name',
    control: textInput({ id, name: 'name', value, maxlength: String(LIMITS.nameMax), placeholder: 'e.g. Inventory Service', required: true }),
  });
}

function descriptionField(id, value = '') {
  return field({
    label: 'Description (optional)',
    id,
    name: 'description',
    control: textArea({ id, name: 'description', maxlength: String(LIMITS.descriptionMax), placeholder: 'What does this system do?' }, value),
  });
}

/** File picker with a live summary of the selection (names only; contents are never read). */
function fileField({ id, label, accept, multiple }) {
  const summary = el('div', { class: 'text-sm text-muted', 'aria-live': 'polite' }, 'No file selected.');
  const input = el('input', {
    id,
    name: 'files',
    type: 'file',
    accept,
    multiple,
    class: 'block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:py-2 file:font-semibold file:text-primary-fg hover:file:bg-primary-hover',
    on: {
      change: () => {
        const files = Array.from(input.files);
        if (files.length === 0) {
          render(summary, 'No file selected.');
          return;
        }
        const shown = files.slice(0, MAX_LISTED_FILES);
        render(
          summary,
          el('p', { class: 'font-medium text-fg' }, `Selected: ${describeFiles(files)}`),
          el('ul', { class: 'mt-1 list-inside list-disc' }, shown.map((file) => el('li', {}, file.name))),
          files.length > shown.length && el('p', {}, `…and ${files.length - shown.length} more`),
        );
      },
    },
  });
  return el('div', { class: 'space-y-2' }, field({ label, id, name: 'files', control: input }), summary);
}

function readName(form) {
  return String(new FormData(form).get('name') ?? '').trim();
}

/**
 * @param {'upload' | 'import' | 'design'} kind
 * @param {{nameExists: (name: string) => boolean, onCreate: (values: {name: string, description: string, fileCount: number}) => void}} options
 */
export function openCreateProjectDialog(kind, { nameExists, onCreate }) {
  const config = {
    upload: {
      title: 'Upload Source Code',
      submitLabel: 'Create project',
      intro: notice(
        'Simulated extraction: your files stay on your computer. They are not read, uploaded or stored. The new project is filled with the sample Online Store architecture so you can explore the workflow.',
        'info',
      ),
      file: fileField({ id: 'create-files', label: 'Source files', accept: SOURCE_ACCEPT, multiple: true }),
    },
    import: {
      title: 'Import Architecture',
      submitLabel: 'Import and open editor',
      intro: notice(
        'Simulated import: the diagram is not read or interpreted. The sample planned architecture is loaded so you can review and adjust it in the editor.',
        'info',
      ),
      file: fileField({ id: 'create-files', label: 'Architecture diagram', accept: DIAGRAM_ACCEPT, multiple: false }),
    },
    design: {
      title: 'Design Architecture',
      submitLabel: 'Create and open editor',
      intro: el('p', { class: 'text-muted' }, 'Create an empty planned design and build it in the Architecture Editor.'),
      file: null,
    },
  }[kind];

  formDialog({
    title: config.title,
    intro: config.intro,
    submitLabel: config.submitLabel,
    fields: [nameField('create-name'), config.file ?? descriptionField('create-description')],
    onSubmit: (form) => {
      const name = readName(form);
      const fileInput = form.elements.namedItem('files');
      const fileCount = fileInput?.files?.length ?? 0;
      const errors = collectErrors({
        name: validateProjectName(name, nameExists),
        files: config.file && fileCount === 0 ? `Select at least one ${kind === 'upload' ? 'source file' : 'diagram file'}.` : '',
      });
      if (!setFieldErrors(form, errors)) return false;
      onCreate({ name, description: String(new FormData(form).get('description') ?? ''), fileCount });
      return true;
    },
  });
}

/**
 * @param {object} project
 * @param {{nameExists: (name: string) => boolean, onSave: (values: {name: string, description: string}) => void}} options
 */
export function openRenameProjectDialog(project, { nameExists, onSave }) {
  formDialog({
    title: 'Rename project',
    submitLabel: 'Save changes',
    fields: [nameField('rename-name', project.name), descriptionField('rename-description', project.description ?? '')],
    onSubmit: (form) => {
      const name = readName(form);
      const errors = collectErrors({ name: validateProjectName(name, nameExists) });
      if (!setFieldErrors(form, errors)) return false;
      onSave({ name, description: String(new FormData(form).get('description') ?? '') });
      return true;
    },
  });
}

/** @returns {Promise<boolean>} */
export function confirmDeleteProject(project) {
  return confirmDialog({
    title: 'Delete project?',
    message: `"${project.name}" and its architecture models will be removed from this browser. You can restore the original demonstration projects later with "Reset demo data".`,
    confirmLabel: 'Delete project',
    danger: true,
  });
}
