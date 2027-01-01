import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/services/api-error.ts';
import { openApp } from './helpers.tsx';

const names = () => screen.getAllByRole('rowheader').map((cell) => within(cell).getByRole('link').textContent);

describe('projects', () => {
  it('lists, searches and sorts', async () => {
    const { user } = await openApp('/projects');
    await screen.findByRole('table', { name: 'Projects' });
    expect(names()).toEqual(['Task board', 'Task board, partly read', 'New project']);
    await user.selectOptions(screen.getByLabelText('Order of the projects'), 'name');
    expect(names()).toEqual(['New project', 'Task board', 'Task board, partly read']);
    await user.type(screen.getByLabelText('Search projects'), 'PARTLY');
    expect(names()).toEqual(['Task board, partly read']);
    expect(screen.getByText('1 of 3 projects')).toBeVisible();
    await user.type(screen.getByLabelText('Search projects'), 'zzz');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(names()).toHaveLength(3);
  });

  it('creates a project and continues with its source code', async () => {
    const { user, currentAddress } = await openApp('/projects');
    await user.click(await screen.findByRole('button', { name: 'New project' }));
    await user.type(screen.getByLabelText('Name'), ' Shop {Enter}');
    await screen.findByRole('heading', { level: 1, name: 'Source code' });
    expect(currentAddress()).toMatch(/^\/projects\/[^/]+\/source$/);
    expect(screen.getByText(/Project "Shop" was created/)).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'History' }));
    await screen.findByRole('heading', { level: 1, name: 'History' });
    expect(screen.queryByText(/Project "Shop" was created/)).not.toBeInTheDocument();
  });

  it('checks the name, also against the server', async () => {
    const { user } = await openApp('/projects');
    await user.click(await screen.findByRole('button', { name: 'New project' }));
    await user.click(screen.getByRole('button', { name: 'Create project' }));
    const name = screen.getByLabelText('Name');
    expect(name).toHaveAccessibleDescription('Enter a name for the project.');
    await user.type(name, 'task BOARD{Enter}');
    await waitFor(() => expect(name).toHaveAccessibleDescription('You already have a project with this name.'));
  });

  it('renames a project', async () => {
    const { user } = await openApp('/projects');
    await user.click(await screen.findByRole('button', { name: 'Edit Task board' }));
    const name = screen.getByLabelText('Name');
    expect(name).toHaveValue('Task board');
    await user.clear(name);
    await user.type(name, 'Kanban{Enter}');
    expect(await screen.findByRole('link', { name: 'Kanban' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('deletes only after a question', async () => {
    const { user } = await openApp('/projects');
    await user.click(await screen.findByRole('button', { name: 'Delete Task board' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(names()).toContain('Task board');
    expect(screen.getByRole('button', { name: 'Delete Task board' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Delete Task board' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete project' }));
    await screen.findByText('Project "Task board" was deleted.');
    await waitFor(() => expect(names()).toEqual(['Task board, partly read', 'New project']));
  });

  it('keeps the question open and shows the error when deleting fails', async () => {
    const { user } = await openApp('/projects', { projects: { remove: async () => { throw new ApiError('network', 'The server cannot be reached.'); } } });
    await user.click(await screen.findByRole('button', { name: 'Delete Task board' }));
    await user.click(screen.getByRole('button', { name: 'Delete project' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('cannot be reached');
    expect(names()).toContain('Task board');
  });

  it('shows a failed load with a retry, and an empty list', async () => {
    let calls = 0;
    const { user } = await openApp('/projects', { projects: { list: async () => {
      calls += 1;
      if (calls === 1) throw new ApiError('timeout', 'The server did not answer in time.');
      return [];
    } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('did not answer in time');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No projects yet')).toBeVisible();
  });
});
